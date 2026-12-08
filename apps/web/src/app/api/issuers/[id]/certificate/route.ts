import { NextResponse } from "next/server";
import {
  ExpiredCertificateError,
  InvalidCertificateError,
  InvalidCertificatePasswordError,
} from "open-nfse";

import { formatDate } from "@/lib/format-currency";
import {
  AuthError,
  ForbiddenError,
  requireCompanyContext,
  type CompanyContext,
} from "@/server/dal/context";
import {
  clearIssuerCertificate,
  getIssuerById,
  updateIssuerCertificateMeta,
} from "@/server/dal/issuers";
import {
  CertificateCnpjMismatchError,
  invalidateIssuerCertificateCache,
  validateCertificatePasswordFromUpload,
} from "@/server/nfse/certificate-provider";
import { can } from "@/server/policies";
import { decryptSecret, encryptSecret } from "@/server/security/certificate-crypto";
import {
  deleteCertificateFile,
  readEncryptedCertificate,
  uploadEncryptedCertificate,
  validateCertificateFile,
} from "@/server/storage/r2-certificates";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

async function requireIssuerCredentialsContext(): Promise<CompanyContext> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }
  return ctx;
}

function logCertificateAudit(params: {
  ctx: CompanyContext;
  issuerId: string;
  action: "download_pfx" | "reveal_password" | "upload" | "delete";
  fileName?: string | null;
  subjectCn?: string | null;
}) {
  console.info(
    "[audit:issuer-certificate]",
    JSON.stringify({
      action: params.action,
      companyId: params.ctx.companyId,
      issuerId: params.issuerId,
      userId: params.ctx.userId,
      role: params.ctx.role,
      fileName: params.fileName ?? undefined,
      subjectCn: params.subjectCn ?? undefined,
      at: new Date().toISOString(),
    }),
  );
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const ctx = await requireIssuerCredentialsContext();
    const { id } = await context.params;
    const issuer = await getIssuerById(id);

    if (!issuer) {
      return errorResponse("Emissor não encontrado", 404);
    }

    if (!issuer.certificateFileKey || !issuer.certificatePasswordCiphertext) {
      return errorResponse("Certificado não configurado", 404);
    }

    const part = new URL(request.url).searchParams.get("part");

    if (part === "password") {
      logCertificateAudit({
        ctx,
        issuerId: issuer.id,
        action: "reveal_password",
        fileName: issuer.certificateFileName,
      });

      return NextResponse.json(
        {
          password: decryptSecret(issuer.certificatePasswordCiphertext),
        },
        {
          headers: {
            "Cache-Control": "no-store",
          },
        },
      );
    }

    const pfx = await readEncryptedCertificate(issuer.certificateFileKey);
    const fileName = issuer.certificateFileName ?? "certificado.pfx";

    logCertificateAudit({
      ctx,
      issuerId: issuer.id,
      action: "download_pfx",
      fileName,
    });

    return new NextResponse(new Uint8Array(pfx), {
      headers: {
        "Content-Type": "application/x-pkcs12",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(fileName)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse("Não autenticado", 401);
    }

    if (error instanceof ForbiddenError) {
      return errorResponse(
        "Apenas administradores podem gerenciar ou acessar o certificado digital",
        403,
      );
    }

    if (error instanceof Error) {
      if (
        error.message === "R2 credentials not configured" ||
        error.message === "R2_BUCKET_NAME not configured"
      ) {
        return errorResponse("Armazenamento de certificados não configurado", 503);
      }
      if (error.message === "certificate-not-found") {
        return errorResponse("Arquivo do certificado não encontrado", 404);
      }
      if (error.message.includes("NFSE_CERT_ENCRYPTION_KEY")) {
        return errorResponse("Criptografia de certificados não configurada", 503);
      }
    }

    throw error;
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await requireIssuerCredentialsContext();
    const { id } = await context.params;
    const issuer = await getIssuerById(id);

    if (!issuer) {
      return errorResponse("Emissor não encontrado", 404);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const password = String(formData.get("password") ?? "");

    if (!(file instanceof File)) {
      return errorResponse("Arquivo do certificado é obrigatório", 400);
    }

    if (!password) {
      return errorResponse("Senha do certificado é obrigatória", 400);
    }

    validateCertificateFile(file);

    const rawPfx = Buffer.from(await file.arrayBuffer());

    let metadata: { expiresAt: Date; subjectCn: string; cnpj: string | null };
    try {
      metadata = await validateCertificatePasswordFromUpload(rawPfx, password, {
        expectedCnpj: issuer.cnpj,
      });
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

      if (certError instanceof CertificateCnpjMismatchError) {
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

    const uploaded = await uploadEncryptedCertificate({
      companyId: issuer.companyId,
      issuerId: issuer.id,
      file,
      previousKey: issuer.certificateFileKey,
    });

    await updateIssuerCertificateMeta(issuer.id, {
      certificateFileKey: uploaded.key,
      certificateFileName: file.name,
      certificateUploadedAt: new Date(),
      certificateExpiresAt: metadata.expiresAt,
      certificateSubjectCn: metadata.subjectCn,
      certificatePasswordCiphertext: encryptSecret(password),
    });

    invalidateIssuerCertificateCache(issuer.id);

    logCertificateAudit({
      ctx,
      issuerId: issuer.id,
      action: "upload",
      fileName: file.name,
      subjectCn: metadata.subjectCn,
    });

    return NextResponse.json({
      success: true,
      subjectCn: metadata.subjectCn,
      expiresAt: metadata.expiresAt.toISOString(),
      cnpj: metadata.cnpj,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse("Não autenticado", 401);
    }

    if (error instanceof ForbiddenError) {
      return errorResponse(
        "Apenas administradores podem enviar ou substituir o certificado digital",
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

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const ctx = await requireIssuerCredentialsContext();
    const { id } = await context.params;
    const issuer = await getIssuerById(id);

    if (!issuer) {
      return errorResponse("Emissor não encontrado", 404);
    }

    if (issuer.certificateFileKey) {
      try {
        await deleteCertificateFile(issuer.certificateFileKey);
      } catch {
        // Ignora falha ao remover do R2
      }
    }

    await clearIssuerCertificate(issuer.id);
    invalidateIssuerCertificateCache(issuer.id);

    logCertificateAudit({
      ctx,
      issuerId: issuer.id,
      action: "delete",
      fileName: issuer.certificateFileName,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse("Não autenticado", 401);
    }

    if (error instanceof ForbiddenError) {
      return errorResponse("Apenas administradores podem remover o certificado digital", 403);
    }

    throw error;
  }
}
