import "server-only";

import { getPrimaryAddressForIssuer } from "@/server/dal/addresses";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { listIssuerServiceProfiles } from "@/server/dal/issuer-service-profiles";
import { getIssuerById } from "@/server/dal/issuers";
import { resolveSigningCertificateForEmission } from "@/server/nfse/certificate-provider";
import { buildNfseClient } from "@/server/nfse/client";
import { can } from "@/server/policies";
import { validateDelegatedIssuerReadiness } from "@/lib/issuer-proxy";

export type VerifyIssuerProxyResult = {
  ok: boolean;
  proxyLegalName?: string;
  certificateExpiresAt?: string;
  mtlsConnected: boolean;
  hasAddress: boolean;
  hasServiceProfile: boolean;
  proxyStatusActive: boolean;
  checks: Array<{ label: string; ok: boolean; detail: string }>;
  message: string;
};

/**
 * Executa diagnóstico completo de prontidão para um emissor em modo procuração:
 * 1. Valida status/vigência da procuração RFB registrada no Facila;
 * 2. Carrega e descriptografa o certificado A1 do emissor procurador;
 * 3. Testa conexão mTLS real contra a API Nacional da NFS-e (Parâmetros Municipais);
 * 4. Confere endereço principal e perfil de serviço/tributação do emissor MEI.
 */
export async function verifyIssuerProxyReadiness(
  issuerId: string,
): Promise<VerifyIssuerProxyResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials") && !can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const issuer = await getIssuerById(issuerId);
  if (!issuer) {
    throw new Error("issuer-not-found");
  }

  if (issuer.certificateMode !== "delegated_issuer") {
    return {
      ok: false,
      mtlsConnected: false,
      hasAddress: false,
      hasServiceProfile: false,
      proxyStatusActive: false,
      checks: [],
      message: "Este emissor não está configurado em modo de procuração eletrônica.",
    };
  }

  const checks: Array<{ label: string; ok: boolean; detail: string }> = [];

  let resolvedSigning;
  try {
    resolvedSigning = await resolveSigningCertificateForEmission(issuer, {
      internal: false,
      requireActiveProxy: false,
    });
  } catch (error) {
    return {
      ok: false,
      mtlsConnected: false,
      hasAddress: false,
      hasServiceProfile: false,
      proxyStatusActive: false,
      checks: [
        {
          label: "Procurador e certificado A1",
          ok: false,
          detail: error instanceof Error ? error.message : "Procurador inválido",
        },
      ],
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível localizar o certificado do procurador.",
    };
  }

  const proxyDisplayName = resolvedSigning.signerDisplayName;

  const readiness = validateDelegatedIssuerReadiness({
    issuer: {
      id: issuer.id,
      companyId: issuer.companyId,
      certificateMode: issuer.certificateMode,
      proxyIssuerId: issuer.proxyIssuerId,
      proxyCertificateId: issuer.proxyCertificateId,
      proxyAuthorizationStatus: issuer.proxyAuthorizationStatus,
      proxyAuthorizationExpiresAt: issuer.proxyAuthorizationExpiresAt,
    },
    proxyIssuer:
      resolvedSigning.source === "proxy_issuer"
        ? {
            id: resolvedSigning.signingIssuer.id,
            companyId: resolvedSigning.signingIssuer.companyId,
            legalName: proxyDisplayName,
            status: resolvedSigning.signingIssuer.status,
            certificateMode: resolvedSigning.signingIssuer.certificateMode,
            certificateFileKey: resolvedSigning.signingIssuer.certificateFileKey,
            certificatePasswordCiphertext:
              resolvedSigning.signingIssuer.certificatePasswordCiphertext,
            certificateExpiresAt: resolvedSigning.signingIssuer.certificateExpiresAt,
          }
        : null,
    proxyCertificate:
      resolvedSigning.source === "proxy_certificate"
        ? {
            id: resolvedSigning.proxyCertificate.id,
            companyId: resolvedSigning.proxyCertificate.companyId,
            label: resolvedSigning.proxyCertificate.label,
            holderType: resolvedSigning.proxyCertificate.holderType,
            holderDocument: resolvedSigning.proxyCertificate.holderDocument,
            status: resolvedSigning.proxyCertificate.status,
            certificateFileKey: resolvedSigning.proxyCertificate.certificateFileKey,
            certificatePasswordCiphertext:
              resolvedSigning.proxyCertificate.certificatePasswordCiphertext,
            certificateExpiresAt: resolvedSigning.proxyCertificate.certificateExpiresAt,
          }
        : null,
  });

  checks.push({
    label: "Status da procuração RFB (serviço 00233)",
    ok: readiness.ok,
    detail: readiness.ok
      ? `Ativa e vinculada ao procurador ${proxyDisplayName} (${resolvedSigning.signerHolderType === "cpf" ? "e-CPF" : "e-CNPJ"}).`
      : readiness.message,
  });

  // Valida descriptografia + abertura real do .pfx do procurador
  let certExpiresAt: Date | undefined;
  let certLoaded = false;
  try {
    const cert = await resolvedSigning.certificateProvider.load();
    certExpiresAt = cert.expiresOn;
    certLoaded = true;
    checks.push({
      label: `Certificado A1 do procurador (${resolvedSigning.signerHolderType === "cpf" ? "e-CPF" : "e-CNPJ"})`,
      ok: true,
      detail: `Carregado com sucesso (titular: ${cert.subject}).`,
    });
  } catch (error) {
    checks.push({
      label: "Certificado A1 do procurador",
      ok: false,
      detail: error instanceof Error ? error.message : "Falha ao abrir o arquivo .pfx.",
    });
  }

  // Testa handshake mTLS real contra a API do Sistema Nacional NFS-e
  let mtlsConnected = false;
  if (certLoaded) {
    const client = buildNfseClient(issuer, {
      certificateProvider: resolvedSigning.certificateProvider,
    });
    try {
      await client.consultarConvenio(issuer.codMunicipioIbge, { useCache: false });
      mtlsConnected = true;
      checks.push({
        label: `Conexão mTLS (${issuer.environment === "producao" ? "Produção" : "Homologação"})`,
        ok: true,
        detail: `Handshake mTLS com o certificado de ${proxyDisplayName} aceito pelo Sistema Nacional.`,
      });
    } catch (error) {
      checks.push({
        label: `Conexão mTLS (${issuer.environment === "producao" ? "Produção" : "Homologação"})`,
        ok: false,
        detail:
          error instanceof Error
            ? `Falha na comunicação com o Sistema Nacional: ${error.message}`
            : "Falha na comunicação mTLS com o Sistema Nacional.",
      });
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  const [address, profiles] = await Promise.all([
    getPrimaryAddressForIssuer(issuer.id),
    listIssuerServiceProfiles(issuer.id),
  ]);

  const hasAddress = Boolean(address);
  const hasServiceProfile = profiles.length > 0;

  checks.push({
    label: "Endereço principal do emissor",
    ok: hasAddress,
    detail: hasAddress
      ? `${address!.city}/${address!.state}`
      : "Cadastre o endereço principal do emissor antes de emitir.",
  });

  checks.push({
    label: "Serviço / tributação (LC 116)",
    ok: hasServiceProfile,
    detail: hasServiceProfile
      ? `${profiles.length} perfil(is) fiscal(is) configurado(s).`
      : "Configure ou clone ao menos uma tributação (ex.: 06.01.01) antes de emitir.",
  });

  const allOk = readiness.ok && certLoaded && mtlsConnected && hasAddress && hasServiceProfile;

  return {
    ok: allOk,
    proxyLegalName: proxyDisplayName,
    certificateExpiresAt: certExpiresAt?.toISOString(),
    mtlsConnected,
    hasAddress,
    hasServiceProfile,
    proxyStatusActive: readiness.ok,
    checks,
    message: allOk
      ? `Tudo pronto! O certificado de ${proxyDisplayName} conectou via mTLS e o emissor está pronto para emitir. (Obs.: a Sefin valida a procuração 00233 na primeira emissão real.)`
      : "Há pendências antes de emitir por procuração. Confira o checklist abaixo.",
  };
}
