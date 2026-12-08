import "server-only";

import { createPrivateKey, X509Certificate } from "node:crypto";

import {
  InvalidCertificateError,
  parsePfx,
  type A1Certificate,
  type CertificateProvider,
} from "open-nfse";

import {
  certificateMatchesIssuerCnpj,
  extractCertificateIdentityFromPem,
  extractCnpjFromCertificatePem,
  formatCnpjDisplay,
  formatProxyDocumentDisplay,
} from "@/lib/certificate-cnpj";
import { validateDelegatedIssuerReadiness, type ProxyHolderType } from "@/lib/issuer-proxy";
import {
  getIssuerById,
  getIssuerByIdInternal,
  type IssuerDetail,
} from "@/server/dal/issuers";
import {
  getProxyCertificateById,
  getProxyCertificateByIdInternal,
  type ProxyCertificateRecord,
} from "@/server/dal/proxy-certificates";
import { decryptSecret } from "@/server/security/certificate-crypto";
import { readEncryptedCertificate } from "@/server/storage/r2-certificates";

type CachedCertificate = {
  uploadedAt: Date | null;
  certificate: A1Certificate;
};

const cache = new Map<string, CachedCertificate>();

export class CertificateDocumentMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CertificateDocumentMismatchError";
  }
}

export class CertificateCnpjMismatchError extends Error {
  readonly expectedCnpj: string;
  readonly certificateCnpj: string | null;
  readonly isCpfCertificate: boolean;

  constructor(params: {
    expectedCnpj: string;
    certificateCnpj: string | null;
    isCpfCertificate: boolean;
  }) {
    const message = params.isCpfCertificate
      ? `O certificado enviado é um e-CPF. Envie o certificado digital e-CNPJ do emissor (${formatCnpjDisplay(params.expectedCnpj)}).`
      : params.certificateCnpj
        ? `O CNPJ do certificado (${formatCnpjDisplay(params.certificateCnpj)}) não corresponde ao CNPJ do emissor (${formatCnpjDisplay(params.expectedCnpj)}).`
        : `Não foi possível identificar o CNPJ no certificado. Envie um certificado digital e-CNPJ (ICP-Brasil A1) correspondente a ${formatCnpjDisplay(params.expectedCnpj)}.`;

    super(message);
    this.name = "CertificateCnpjMismatchError";
    this.expectedCnpj = params.expectedCnpj;
    this.certificateCnpj = params.certificateCnpj;
    this.isCpfCertificate = params.isCpfCertificate;
  }
}

function assertCertificateMatchesPrivateKey(parsed: A1Certificate) {
  try {
    const x509 = new X509Certificate(parsed.certPem);
    const privateKey = createPrivateKey(parsed.keyPem);
    if (!x509.checkPrivateKey(privateKey)) {
      throw new InvalidCertificateError(
        "A chave privada do arquivo .pfx não corresponde ao certificado encontrado.",
      );
    }
  } catch (error) {
    if (error instanceof InvalidCertificateError) {
      throw error;
    }
    throw new InvalidCertificateError("Não foi possível validar o par chave/certificado do .pfx.", {
      cause: error,
    });
  }
}

export class IssuerCertificateProvider implements CertificateProvider {
  constructor(
    private readonly issuerId: string,
    private readonly options?: { companyId?: string },
  ) {}

  async load(): Promise<A1Certificate> {
    const issuer = this.options?.companyId
      ? await getIssuerByIdInternal(this.options.companyId, this.issuerId)
      : await getIssuerById(this.issuerId);

    if (!issuer?.certificateFileKey || !issuer.certificatePasswordCiphertext) {
      throw new Error("certificate-not-configured");
    }

    const cached = cache.get(this.issuerId);
    if (
      cached &&
      cached.uploadedAt?.getTime() === issuer.certificateUploadedAt?.getTime()
    ) {
      return cached.certificate;
    }

    const encryptedPfx = await readEncryptedCertificate(issuer.certificateFileKey);
    const password = decryptSecret(issuer.certificatePasswordCiphertext);
    const certificate = parsePfx(encryptedPfx, password);

    cache.set(this.issuerId, {
      uploadedAt: issuer.certificateUploadedAt,
      certificate,
    });

    return certificate;
  }
}

export class ProxyCertificateProvider implements CertificateProvider {
  constructor(
    private readonly proxyCertificateId: string,
    private readonly options?: { companyId?: string },
  ) {}

  async load(): Promise<A1Certificate> {
    const certRecord = this.options?.companyId
      ? await getProxyCertificateByIdInternal(this.options.companyId, this.proxyCertificateId)
      : await getProxyCertificateById(this.proxyCertificateId);

    if (!certRecord?.certificateFileKey || !certRecord.certificatePasswordCiphertext) {
      throw new Error("proxy-certificate-not-configured");
    }

    const cacheKey = `proxy:${this.proxyCertificateId}`;
    const cached = cache.get(cacheKey);
    if (
      cached &&
      cached.uploadedAt?.getTime() === certRecord.certificateUploadedAt.getTime()
    ) {
      return cached.certificate;
    }

    const encryptedPfx = await readEncryptedCertificate(certRecord.certificateFileKey);
    const password = decryptSecret(certRecord.certificatePasswordCiphertext);
    const certificate = parsePfx(encryptedPfx, password);

    cache.set(cacheKey, {
      uploadedAt: certRecord.certificateUploadedAt,
      certificate,
    });

    return certificate;
  }
}

export type ResolvedSigningCertificate =
  | {
      source: "own_a1";
      isDelegated: false;
      signingIssuer: IssuerDetail;
      certificateProvider: CertificateProvider;
      signerDisplayName: string;
      signerDocument: string;
      signerHolderType: "cnpj";
      signedByIssuerId: string;
      signedByProxyCertificateId: null;
    }
  | {
      source: "proxy_issuer";
      isDelegated: true;
      signingIssuer: IssuerDetail;
      certificateProvider: CertificateProvider;
      signerDisplayName: string;
      signerDocument: string;
      signerHolderType: "cnpj";
      signedByIssuerId: string;
      signedByProxyCertificateId: null;
    }
  | {
      source: "proxy_certificate";
      isDelegated: true;
      proxyCertificate: ProxyCertificateRecord;
      certificateProvider: CertificateProvider;
      signerDisplayName: string;
      signerDocument: string;
      signerHolderType: ProxyHolderType;
      signedByIssuerId: null;
      signedByProxyCertificateId: string;
    };

/**
 * Resolve qual certificado A1 será usado no mTLS e na assinatura XMLDSig da DPS:
 * - `own_a1`: usa o certificado e-CNPJ do próprio emissor.
 * - `delegated_issuer` + `proxyIssuerId`: usa o certificado e-CNPJ de outro emissor da empresa.
 * - `delegated_issuer` + `proxyCertificateId`: usa o certificado de procurador (e-CPF ou e-CNPJ A1).
 */
export async function resolveSigningCertificateForEmission(
  issuer: IssuerDetail,
  options?: { internal?: boolean; requireActiveProxy?: boolean },
): Promise<ResolvedSigningCertificate> {
  if (issuer.certificateMode === "own_a1") {
    if (!issuer.certificateFileKey || !issuer.certificatePasswordCiphertext) {
      throw new Error("certificate-not-configured");
    }
    if (issuer.certificateExpiresAt && issuer.certificateExpiresAt.getTime() < Date.now()) {
      throw new Error(
        "O certificado digital A1 do emissor está expirado. Substitua-o antes de emitir.",
      );
    }

    return {
      source: "own_a1",
      isDelegated: false,
      signingIssuer: issuer,
      certificateProvider: new IssuerCertificateProvider(
        issuer.id,
        options?.internal ? { companyId: issuer.companyId } : undefined,
      ),
      signerDisplayName: issuer.tradeName || issuer.legalName,
      signerDocument: issuer.cnpj,
      signerHolderType: "cnpj",
      signedByIssuerId: issuer.id,
      signedByProxyCertificateId: null,
    };
  }

  if (issuer.certificateMode === "delegated_issuer") {
    if (issuer.proxyCertificateId) {
      const proxyCert = options?.internal
        ? await getProxyCertificateByIdInternal(issuer.companyId, issuer.proxyCertificateId)
        : await getProxyCertificateById(issuer.proxyCertificateId);

      if (options?.requireActiveProxy !== false) {
        const check = validateDelegatedIssuerReadiness({
          issuer: {
            id: issuer.id,
            companyId: issuer.companyId,
            certificateMode: issuer.certificateMode,
            proxyIssuerId: issuer.proxyIssuerId,
            proxyCertificateId: issuer.proxyCertificateId,
            proxyAuthorizationStatus: issuer.proxyAuthorizationStatus,
            proxyAuthorizationExpiresAt: issuer.proxyAuthorizationExpiresAt,
          },
          proxyCertificate: proxyCert
            ? {
                id: proxyCert.id,
                companyId: proxyCert.companyId,
                label: proxyCert.label,
                holderType: proxyCert.holderType,
                holderDocument: proxyCert.holderDocument,
                status: proxyCert.status,
                certificateFileKey: proxyCert.certificateFileKey,
                certificatePasswordCiphertext: proxyCert.certificatePasswordCiphertext,
                certificateExpiresAt: proxyCert.certificateExpiresAt,
              }
            : null,
        });

        if (!check.ok) {
          throw new Error(check.message);
        }
      } else {
        if (!proxyCert) {
          throw new Error("Certificado do procurador não encontrado.");
        }
        if (proxyCert.status !== "active") {
          throw new Error(`O certificado procurador "${proxyCert.label}" está inativo.`);
        }
        if (!proxyCert.certificateFileKey || !proxyCert.certificatePasswordCiphertext) {
          throw new Error(
            `Configure o arquivo .pfx do certificado procurador "${proxyCert.label}".`,
          );
        }
      }

      return {
        source: "proxy_certificate",
        isDelegated: true,
        proxyCertificate: proxyCert!,
        certificateProvider: new ProxyCertificateProvider(
          proxyCert!.id,
          options?.internal ? { companyId: proxyCert!.companyId } : undefined,
        ),
        signerDisplayName: proxyCert!.label,
        signerDocument: proxyCert!.holderDocument,
        signerHolderType: proxyCert!.holderType,
        signedByIssuerId: null,
        signedByProxyCertificateId: proxyCert!.id,
      };
    }

    const proxyIssuer = issuer.proxyIssuerId
      ? options?.internal
        ? await getIssuerByIdInternal(issuer.companyId, issuer.proxyIssuerId)
        : await getIssuerById(issuer.proxyIssuerId)
      : null;

    if (options?.requireActiveProxy !== false) {
      const check = validateDelegatedIssuerReadiness({
        issuer: {
          id: issuer.id,
          companyId: issuer.companyId,
          certificateMode: issuer.certificateMode,
          proxyIssuerId: issuer.proxyIssuerId,
          proxyCertificateId: issuer.proxyCertificateId,
          proxyAuthorizationStatus: issuer.proxyAuthorizationStatus,
          proxyAuthorizationExpiresAt: issuer.proxyAuthorizationExpiresAt,
        },
        proxyIssuer: proxyIssuer
          ? {
              id: proxyIssuer.id,
              companyId: proxyIssuer.companyId,
              legalName: proxyIssuer.tradeName || proxyIssuer.legalName,
              status: proxyIssuer.status,
              certificateMode: proxyIssuer.certificateMode,
              certificateFileKey: proxyIssuer.certificateFileKey,
              certificatePasswordCiphertext: proxyIssuer.certificatePasswordCiphertext,
              certificateExpiresAt: proxyIssuer.certificateExpiresAt,
            }
          : null,
      });

      if (!check.ok) {
        throw new Error(check.message);
      }
    } else {
      if (!proxyIssuer) {
        throw new Error("Emissor procurador não encontrado.");
      }
      if (proxyIssuer.certificateMode !== "own_a1") {
        throw new Error(
          "Procuração em cadeia não é permitida. O procurador precisa possuir certificado digital A1 próprio.",
        );
      }
      if (!proxyIssuer.certificateFileKey || !proxyIssuer.certificatePasswordCiphertext) {
        throw new Error(
          `Configure o certificado digital A1 no emissor procurador "${proxyIssuer.tradeName || proxyIssuer.legalName}".`,
        );
      }
    }

    return {
      source: "proxy_issuer",
      isDelegated: true,
      signingIssuer: proxyIssuer!,
      certificateProvider: new IssuerCertificateProvider(
        proxyIssuer!.id,
        options?.internal ? { companyId: proxyIssuer!.companyId } : undefined,
      ),
      signerDisplayName: proxyIssuer!.tradeName || proxyIssuer!.legalName,
      signerDocument: proxyIssuer!.cnpj,
      signerHolderType: "cnpj",
      signedByIssuerId: proxyIssuer!.id,
      signedByProxyCertificateId: null,
    };
  }

  throw new Error("O modo de procuração institucional da plataforma ainda não está ativo.");
}

export function invalidateIssuerCertificateCache(issuerId: string) {
  cache.delete(issuerId);
}

export function invalidateProxyCertificateCache(proxyCertificateId: string) {
  cache.delete(`proxy:${proxyCertificateId}`);
}

export async function parseIssuerCertificate(
  issuerId: string,
  password: string,
): Promise<{ expiresAt: Date; subjectCn: string; cnpj: string | null }> {
  const issuer = await getIssuerById(issuerId);

  if (!issuer?.certificateFileKey) {
    throw new Error("certificate-not-uploaded");
  }

  const encryptedPfx = await readEncryptedCertificate(issuer.certificateFileKey);
  const parsed = parsePfx(encryptedPfx, password);
  assertCertificateMatchesPrivateKey(parsed);
  const extracted = extractCnpjFromCertificatePem(parsed.certPem, parsed.subject);

  return {
    expiresAt: parsed.expiresOn,
    subjectCn: parsed.subject,
    cnpj: extracted.cnpj,
  };
}

export async function validateCertificatePasswordFromUpload(
  pfxBuffer: Buffer,
  password: string,
  options?: { expectedCnpj?: string },
): Promise<{ expiresAt: Date; subjectCn: string; cnpj: string | null }> {
  const parsed = parsePfx(pfxBuffer, password);
  assertCertificateMatchesPrivateKey(parsed);

  const extracted = extractCnpjFromCertificatePem(parsed.certPem, parsed.subject);

  if (options?.expectedCnpj) {
    if (extracted.isCpfCertificate && !extracted.cnpj) {
      throw new CertificateCnpjMismatchError({
        expectedCnpj: options.expectedCnpj,
        certificateCnpj: null,
        isCpfCertificate: true,
      });
    }

    if (!extracted.cnpj || !certificateMatchesIssuerCnpj(extracted.cnpj, options.expectedCnpj)) {
      throw new CertificateCnpjMismatchError({
        expectedCnpj: options.expectedCnpj,
        certificateCnpj: extracted.cnpj,
        isCpfCertificate: false,
      });
    }
  }

  return {
    expiresAt: parsed.expiresOn,
    subjectCn: parsed.subject,
    cnpj: extracted.cnpj,
  };
}

export async function validateProxyCertificateFromUpload(
  pfxBuffer: Buffer,
  password: string,
  options?: { expectedDocument?: string; expectedHolderType?: ProxyHolderType },
): Promise<{
  expiresAt: Date;
  subjectCn: string;
  holderType: ProxyHolderType;
  document: string;
  holderName: string;
}> {
  const parsed = parsePfx(pfxBuffer, password);
  assertCertificateMatchesPrivateKey(parsed);

  const identity = extractCertificateIdentityFromPem(parsed.certPem, parsed.subject);

  if (!identity.holderType || !identity.document) {
    throw new CertificateDocumentMismatchError(
      "Não foi possível identificar o CPF ou CNPJ no certificado. Envie um certificado digital ICP-Brasil A1 (e-CPF ou e-CNPJ).",
    );
  }

  if (options?.expectedDocument && identity.document !== options.expectedDocument) {
    const expectedType = options.expectedHolderType ?? identity.holderType;
    throw new CertificateDocumentMismatchError(
      `O documento do certificado (${formatProxyDocumentDisplay(identity.holderType, identity.document)}) não corresponde ao procurador cadastrado (${formatProxyDocumentDisplay(expectedType, options.expectedDocument)}).`,
    );
  }

  return {
    expiresAt: parsed.expiresOn,
    subjectCn: parsed.subject,
    holderType: identity.holderType,
    document: identity.document,
    holderName: identity.holderName || parsed.subject,
  };
}
