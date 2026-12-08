import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ExpiredCertificateError,
  InvalidCertificateError,
  InvalidCertificatePasswordError,
} from "open-nfse";

import { formatProxyDocumentDisplay } from "@/lib/certificate-cnpj";
import { formatDate } from "@/lib/format-currency";
import {
  AuthError,
  ForbiddenError,
  requireCompanyContext,
  type CompanyContext,
} from "@/server/dal/context";
import {
  createProxyCertificate,
  getProxyCertificateByDocument,
  isDuplicateProxyCertificateDocumentError,
} from "@/server/dal/proxy-certificates";
import {
  CertificateDocumentMismatchError,
  validateProxyCertificateFromUpload,
} from "@/server/nfse/certificate-provider";
import { can } from "@/server/policies";
import { encryptSecret } from "@/server/security/certificate-crypto";
import {
  deleteCertificateFile,
  uploadEncryptedProxyCertificate,
  validateCertificateFile,
} from "@/server/storage/r2-certificates";

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

async function requireCredentialsContext(): Promise<CompanyContext> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }
  return ctx;
}

export async function POST(request: Request) {
  try {
    const ctx = await requireCredentialsContext();

    const formData = await request.formData();
    const file = formData.get("file");
    const password = String(formData.get("password") ?? "");
    const rawLabel = String(formData.get("label") ?? "").trim();

    if (!(file instanceof File)) {
      return errorResponse("Arquivo do certificado é obrigatório", 400);
    }

    if (!password) {
      return errorResponse("Senha do certificado é obrigatória", 400);
    }

    validateCertificateFile(file);

    const rawPfx = Buffer.from(await file.arrayBuffer());

    let metadata: Awaited<ReturnType<typeof validateProxyCertificateFromUpload>>;
    try {
      metadata = await validateProxyCertificateFromUpload(rawPfx, password);
    } catch (certError) {
      if (certError instanceof ExpiredCertificateError) {
        return errorResponse(
          `Certificado expirado em ${formatDate(certError.expiredOn)}. Envie um certificado A1 dentro da validade.`,
          400,
        );
      }
      if (certError instanceof InvalidCertificatePasswordError) {
        return errorResponse("Senha do certificado incorreta. Verifique e tente novamente.", 400);
      }
      if (certError instanceof CertificateDocumentMismatchError) {
        return errorResponse(certError.message, 400);
      }
      if (certError instanceof InvalidCertificateError) {
        return errorResponse(
          `Arquivo de certificado inválido ou corrompido: ${certError.message}`,
          400,
        );
      }
      return errorResponse("Senha do certificado inválida ou arquivo corrompido", 400);
    }

    const existing = await getProxyCertificateByDocument(metadata.document);
    if (existing) {
      return errorResponse(
        `Já existe um certificado de procurador cadastrado para ${formatProxyDocumentDisplay(metadata.holderType, metadata.document)} ("${existing.label}"). Use a opção "Substituir certificado" no registro existente para renová-lo.`,
        409,
      );
    }

    const id = randomUUID();
    const label = (rawLabel || metadata.holderName).slice(0, 120);

    const uploaded = await uploadEncryptedProxyCertificate({
      companyId: ctx.companyId,
      proxyCertificateId: id,
      file,
    });

    try {
      const created = await createProxyCertificate({
        id,
        label,
        holderType: metadata.holderType,
        holderDocument: metadata.document,
        holderName: metadata.holderName,
        certificateFileKey: uploaded.key,
        certificateFileName: file.name,
        certificateUploadedAt: new Date(),
        certificateExpiresAt: metadata.expiresAt,
        certificateSubjectCn: metadata.subjectCn,
        certificatePasswordCiphertext: encryptSecret(password),
      });

      console.info(
        "[audit:proxy-certificate]",
        JSON.stringify({
          action: "create",
          companyId: ctx.companyId,
          proxyCertificateId: created.id,
          holderType: created.holderType,
          userId: ctx.userId,
          role: ctx.role,
          fileName: file.name,
          at: new Date().toISOString(),
        }),
      );

      return NextResponse.json({
        id: created.id,
        label: created.label,
        holderType: created.holderType,
        holderDocument: created.holderDocument,
        holderName: created.holderName,
        expiresAt: created.certificateExpiresAt.toISOString(),
      });
    } catch (dbError) {
      await deleteCertificateFile(uploaded.key).catch(() => undefined);
      if (isDuplicateProxyCertificateDocumentError(dbError)) {
        return errorResponse(
          "Já existe um certificado de procurador cadastrado para este CPF/CNPJ.",
          409,
        );
      }
      throw dbError;
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse("Não autenticado", 401);
    }
    if (error instanceof ForbiddenError) {
      return errorResponse(
        "Apenas administradores podem cadastrar certificados de procuradores",
        403,
      );
    }
    if (error instanceof Error) {
      if (error.message === "file-required") {
        return errorResponse("Arquivo do certificado é obrigatório", 400);
      }
      if (error.message === "file-too-large") {
        return errorResponse("O arquivo deve ter no máximo 5 MB", 400);
      }
      if (error.message === "file-not-pfx") {
        return errorResponse("Apenas arquivos .pfx ou .p12 são permitidos", 400);
      }
      if (
        error.message === "R2 credentials not configured" ||
        error.message === "R2_BUCKET_NAME not configured"
      ) {
        return errorResponse("Armazenamento de certificados não configurado", 503);
      }
      if (error.message.includes("NFSE_CERT_ENCRYPTION_KEY")) {
        return errorResponse("Criptografia de certificados não configurada", 503);
      }
    }

    throw error;
  }
}
