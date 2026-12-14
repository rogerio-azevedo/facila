import "server-only";

import { pdflibAddPlaceholder } from "@signpdf/placeholder-pdf-lib";
import signpdf from "@signpdf/signpdf";
import { P12Signer } from "@signpdf/signer-p12";
import { parsePfx } from "open-nfse";
import { PDFDocument } from "pdf-lib";

import { getOrCreateCompanyContractSettingsInternal } from "@/server/dal/company-contract-settings";
import { getIssuerByIdInternal } from "@/server/dal/issuers";
import { decryptSecret } from "@/server/security/certificate-crypto";
import { readEncryptedCertificate } from "@/server/storage/r2-certificates";

export type LoadedPadesCertificate = {
  source: "platform_a1" | "issuer_a1";
  pfxBuffer: Buffer;
  password: string;
  subjectCn: string;
  expiresAt: Date;
  contactInfo: string;
};

export type PlatformCertificateStatus = {
  configured: boolean;
  valid: boolean;
  subjectCn: string | null;
  expiresAt: string | null;
  error?: string;
};

/**
 * Carrega o certificado e-CNPJ A1 institucional da Plataforma Fácila a partir das variáveis de ambiente:
 * - FACILA_PLATFORM_SIGNING_CERT_PFX_BASE64
 * - FACILA_PLATFORM_SIGNING_CERT_PASSWORD
 */
export function loadPlatformSigningCertificate(): LoadedPadesCertificate | null {
  const b64 = process.env.FACILA_PLATFORM_SIGNING_CERT_PFX_BASE64?.trim();
  const password = process.env.FACILA_PLATFORM_SIGNING_CERT_PASSWORD?.trim();
  if (!b64 || !password) return null;

  try {
    const pfxBuffer = Buffer.from(b64, "base64");
    const parsed = parsePfx(pfxBuffer, password);
    if (parsed.expiresOn.getTime() < Date.now()) {
      console.warn("[pades-signer] Certificado A1 institucional da Plataforma Fácila expirado.");
      return null;
    }
    return {
      source: "platform_a1",
      pfxBuffer,
      password,
      subjectCn:
        process.env.FACILA_PLATFORM_SIGNING_CERT_LABEL?.trim() ||
        parsed.subject ||
        "Plataforma Fácila ERP",
      expiresAt: parsed.expiresOn,
      contactInfo: process.env.SMTP_FROM_EMAIL?.trim() || "assinaturas@facila.app",
    };
  } catch (err) {
    console.warn("[pades-signer] Falha ao ler certificado A1 da Plataforma Fácila:", err);
    return null;
  }
}

export function getPlatformCertificateStatus(): PlatformCertificateStatus {
  const b64 = process.env.FACILA_PLATFORM_SIGNING_CERT_PFX_BASE64?.trim();
  const password = process.env.FACILA_PLATFORM_SIGNING_CERT_PASSWORD?.trim();
  if (!b64 || !password) {
    return { configured: false, valid: false, subjectCn: null, expiresAt: null };
  }

  try {
    const parsed = parsePfx(Buffer.from(b64, "base64"), password);
    const expired = parsed.expiresOn.getTime() < Date.now();
    return {
      configured: true,
      valid: !expired,
      subjectCn:
        process.env.FACILA_PLATFORM_SIGNING_CERT_LABEL?.trim() || parsed.subject || null,
      expiresAt: parsed.expiresOn.toISOString(),
      ...(expired ? { error: "Certificado A1 institucional expirado." } : {}),
    };
  } catch {
    return {
      configured: true,
      valid: false,
      subjectCn: null,
      expiresAt: null,
      error: "Não foi possível abrir o arquivo .pfx institucional (verifique base64 e senha).",
    };
  }
}

export async function loadIssuerSigningCertificate(
  companyId: string,
  issuerId: string,
): Promise<LoadedPadesCertificate | null> {
  try {
    const issuer = await getIssuerByIdInternal(companyId, issuerId);
    if (
      !issuer ||
      !issuer.certificateFileKey ||
      !issuer.certificatePasswordCiphertext ||
      (issuer.certificateExpiresAt && issuer.certificateExpiresAt.getTime() < Date.now())
    ) {
      return null;
    }

    const pfxBuffer = await readEncryptedCertificate(issuer.certificateFileKey);
    const password = decryptSecret(issuer.certificatePasswordCiphertext);
    const parsed = parsePfx(pfxBuffer, password);
    if (parsed.expiresOn.getTime() < Date.now()) {
      return null;
    }

    return {
      source: "issuer_a1",
      pfxBuffer,
      password,
      subjectCn: issuer.certificateSubjectCn || parsed.subject || issuer.legalName,
      expiresAt: parsed.expiresOn,
      contactInfo: issuer.email || "contato@empresa.com.br",
    };
  } catch (err) {
    console.warn("[pades-signer] Falha ao carregar A1 do emissor:", err);
    return null;
  }
}

/**
 * Aplica assinatura digital criptográfica no padrão PAdES (`ETSI.CAdES.detached`)
 * sobre um PDF usando certificado PKCS#12 (.pfx / ICP-Brasil A1).
 *
 * IMPORTANTE: salva com `useObjectStreams: false` para garantir tabela xref tradicional
 * compatível com `/ByteRange` exigido pelo Adobe Acrobat Reader e Validador ITI.
 */
export async function applyPadesSignatureToPdfBuffer(params: {
  pdfBuffer: Buffer;
  pfxBuffer: Buffer;
  password: string;
  signerName: string;
  reason: string;
  location: string;
  contactInfo: string;
  signingTime?: Date;
}): Promise<{ signedPdfBuffer: Buffer; signedAt: Date }> {
  const signingTime = params.signingTime ?? new Date();
  const pdfDoc = await PDFDocument.load(params.pdfBuffer, { ignoreEncryption: true });

  pdflibAddPlaceholder({
    pdfDoc,
    reason: params.reason,
    contactInfo: params.contactInfo,
    name: params.signerName,
    location: params.location,
    signingTime,
    signatureLength: 16384,
    subFilter: "ETSI.CAdES.detached",
    appName: "Facila ERP",
  });

  const preparedBytes = await pdfDoc.save({ useObjectStreams: false });
  const preparedBuffer = Buffer.from(preparedBytes);

  const signer = new P12Signer(params.pfxBuffer, {
    passphrase: params.password,
    asn1StrictParsing: false,
  });

  const signedPdfBuffer = await signpdf.sign(preparedBuffer, signer, signingTime);
  return { signedPdfBuffer, signedAt: signingTime };
}

/**
 * Resolve qual certificado A1 (Emissor da empresa ou Plataforma Fácila) deve selar o PDF
 * finalizado de acordo com `company_contract_settings` e aplica a selagem PAdES.
 * Nunca lança exceção bloqueante caso nenhum A1 esteja configurado — retorna `sealed: false`.
 */
export async function resolveAndSealContractPdfWithPades(params: {
  companyId: string;
  pdfBuffer: Buffer;
  documentCode: string;
  verificationCode: string;
  location?: string | null;
}): Promise<
  | {
      sealed: true;
      pdfBuffer: Buffer;
      signerCn: string;
      source: "platform_a1" | "issuer_a1";
      sealedAt: Date;
    }
  | { sealed: false; pdfBuffer: Buffer; reason: string }
> {
  const settings = await getOrCreateCompanyContractSettingsInternal(params.companyId);

  let cert: LoadedPadesCertificate | null = null;

  // 1. Prioriza A1 do Emissor quando explicitamente escolhido pela empresa
  if (settings.defaultPadesIssuerId) {
    cert = await loadIssuerSigningCertificate(params.companyId, settings.defaultPadesIssuerId);
  }

  // 2. Caso contrário (ou se o do emissor não estiver ativo), usa o A1 institucional da Plataforma Fácila
  if (!cert && settings.sealWithPlatformCertificate) {
    cert = loadPlatformSigningCertificate();
  }

  if (!cert) {
    return {
      sealed: false,
      pdfBuffer: params.pdfBuffer,
      reason: "Nenhum certificado A1 ativo configurado para selagem PAdES.",
    };
  }

  const location =
    params.location ||
    (settings.defaultForumCity && settings.defaultForumState
      ? `${settings.defaultForumCity}, ${settings.defaultForumState} - Brasil`
      : "Brasil");

  const reason =
    cert.source === "platform_a1"
      ? `Selo de integridade de provedor de assinatura — Fácila ERP (${params.documentCode} · ${params.verificationCode})`
      : `Assinatura digital ICP-Brasil A1 e selo de integridade (${params.documentCode} · ${params.verificationCode})`;

  try {
    const { signedPdfBuffer, signedAt } = await applyPadesSignatureToPdfBuffer({
      pdfBuffer: params.pdfBuffer,
      pfxBuffer: cert.pfxBuffer,
      password: cert.password,
      signerName: cert.subjectCn,
      reason,
      location,
      contactInfo: cert.contactInfo,
    });

    return {
      sealed: true,
      pdfBuffer: signedPdfBuffer,
      signerCn: cert.subjectCn,
      source: cert.source,
      sealedAt: signedAt,
    };
  } catch (err) {
    console.error("[pades-signer] Falha ao aplicar selagem PAdES no PDF:", err);
    return {
      sealed: false,
      pdfBuffer: params.pdfBuffer,
      reason: err instanceof Error ? err.message : "Erro ao aplicar assinatura PAdES.",
    };
  }
}
