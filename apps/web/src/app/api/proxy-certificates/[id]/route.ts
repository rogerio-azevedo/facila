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
import { countDelegatedIssuersByProxyCertificateId } from "@/server/dal/issuers";
import {
  deleteProxyCertificate,
  getProxyCertificateById,
  updateProxyCertificateFile,
} from "@/server/dal/proxy-certificates";
import {
  CertificateDocumentMismatchError,
  invalidateProxyCertificateCache,
  validateProxyCertificateFromUpload,
} from "@/server/nfse/certificate-provider";
import { can } from "@/server/policies";
import { decryptSecret, encryptSecret } from "@/server/security/certificate-crypto";
import {
  deleteCertificateFile,
  readEncryptedCertificate,
  uploadEncryptedProxyCertificate,
  validateCertificateFile,
} from "@/server/storage/r2-certificates";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

export async function GET(request: Request, context: RouteContext) {
  try {
    const ctx = await requireCredentialsContext();
    const { id } = await context.params;
    const cert = await getProxyCertificateById(id);

    if (!cert) {
      return errorResponse("Certificado de procurador não encontrado", 404);
    }

    const part = new URL(request.url).searchParams.get("part");

    if (part === "password") {
      console.info(
        "[audit:proxy-certificate]",
        JSON.stringify({
          action: "reveal_password",
          companyId: ctx.companyId,
          proxyCertificateId: cert.id,
          userId: ctx.userId,
          role: ctx.role,
          at: new Date().toISOString(),
        }),
      );

      return NextResponse.json(
        { password: decryptSecret(cert.certificatePasswordCiphertext) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const pfx = await readEncryptedCertificate(cert.certificateFileKey);
    const fileName = cert.certificateFileName || "certificado-procurador.pfx";

    console.info(
      "[audit:proxy-certificate]",
      JSON.stringify({
        action: "download_pfx",
        companyId: ctx.companyId,
        proxyCertificateId: cert.id,
        userId: ctx.userId,
        role: ctx.role,
        fileName,
        at: new Date().toISOString(),
      }),
    );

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
        "Apenas administradores podem acessar certificados de procuradores",
        403,
      );
    }
    if (error instanceof Error && error.message === "certificate-not-found") {
      return errorResponse("Arquivo do certificado não encontrado", 404);
    }
    throw error;
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await requireCredentialsContext();
    const { id } = await context.params;
    const existing = await getProxyCertificateById(id);

    if (!existing) {
      return errorResponse("Certificado de procurador não encontrado", 404);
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

    let metadata: Awaited<ReturnType<typeof validateProxyCertificateFromUpload>>;
    try {
      metadata = await validateProxyCertificateFromUpload(rawPfx, password, {
        expectedDocument: existing.holderDocument,
        expectedHolderType: existing.holderType,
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

    const uploaded = await uploadEncryptedProxyCertificate({
      companyId: existing.companyId,
      proxyCertificateId: existing.id,
      file,
      previousKey: existing.certificateFileKey,
    });

    await updateProxyCertificateFile(existing.id, {
      holderName: metadata.holderName,
      certificateFileKey: uploaded.key,
      certificateFileName: file.name,
      certificateUploadedAt: new Date(),
      certificateExpiresAt: metadata.expiresAt,
      certificateSubjectCn: metadata.subjectCn,
      certificatePasswordCiphertext: encryptSecret(password),
    });

    invalidateProxyCertificateCache(existing.id);

    console.info(
      "[audit:proxy-certificate]",
      JSON.stringify({
        action: "replace",
        companyId: ctx.companyId,
        proxyCertificateId: existing.id,
        userId: ctx.userId,
        role: ctx.role,
        fileName: file.name,
        at: new Date().toISOString(),
      }),
    );

    return NextResponse.json({
      success: true,
      expiresAt: metadata.expiresAt.toISOString(),
      subjectCn: metadata.subjectCn,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse("Não autenticado", 401);
    }
    if (error instanceof ForbiddenError) {
      return errorResponse(
        "Apenas administradores podem substituir certificados de procuradores",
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
    }
    throw error;
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const ctx = await requireCredentialsContext();
    const { id } = await context.params;
    const existing = await getProxyCertificateById(id);

    if (!existing) {
      return errorResponse("Certificado de procurador não encontrado", 404);
    }

    const linkedCount = await countDelegatedIssuersByProxyCertificateId(existing.id);
    if (linkedCount > 0) {
      return errorResponse(
        `Este certificado atua como procurador de ${linkedCount} emissor(es). Desvincule os emissores delegados antes de excluí-lo.`,
        409,
      );
    }

    await deleteProxyCertificate(existing.id);
    invalidateProxyCertificateCache(existing.id);

    await deleteCertificateFile(existing.certificateFileKey).catch(() => undefined);

    console.info(
      "[audit:proxy-certificate]",
      JSON.stringify({
        action: "delete",
        companyId: ctx.companyId,
        proxyCertificateId: existing.id,
        userId: ctx.userId,
        role: ctx.role,
        at: new Date().toISOString(),
      }),
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof AuthError) {
      return errorResponse("Não autenticado", 401);
    }
    if (error instanceof ForbiddenError) {
      return errorResponse(
        "Apenas administradores podem excluir certificados de procuradores",
        403,
      );
    }
    throw error;
  }
}
