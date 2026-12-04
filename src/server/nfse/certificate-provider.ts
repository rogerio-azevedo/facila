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
  extractCnpjFromCertificatePem,
  formatCnpjDisplay,
} from "@/lib/certificate-cnpj";
import { getIssuerById, getIssuerByIdInternal } from "@/server/dal/issuers";
import { decryptSecret } from "@/server/security/certificate-crypto";
import { readEncryptedCertificate } from "@/server/storage/r2-certificates";

type CachedCertificate = {
  uploadedAt: Date | null;
  certificate: A1Certificate;
};

const cache = new Map<string, CachedCertificate>();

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

export function invalidateIssuerCertificateCache(issuerId: string) {
  cache.delete(issuerId);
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
