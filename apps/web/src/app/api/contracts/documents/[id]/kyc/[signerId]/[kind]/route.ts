import { NextResponse } from "next/server";

import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getSignerByIdInternal } from "@/server/dal/contract-document-signers";
import { getContractDocumentByIdInternal } from "@/server/dal/contract-documents";
import { can } from "@/server/policies";
import { downloadDecryptedContractKycImage } from "@/server/storage/r2-contract-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function detectImageMime(buf: Buffer): string {
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return "image/jpeg";
  }
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "application/octet-stream";
}

/**
 * Rota restrita a administradores (`contract-settings:manage`) para auditoria de evidências KYC
 * (Selfie / RG-CNH) armazenadas sob criptografia AES-256-GCM no R2.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; signerId: string; kind: string }> },
) {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "contract-settings:manage")) {
      return NextResponse.json(
        { error: "Apenas administradores podem auditar evidências KYC." },
        { status: 403 },
      );
    }

    const { id, signerId, kind } = await context.params;
    if (kind !== "selfie" && kind !== "id_doc") {
      return NextResponse.json({ error: "Tipo de evidência inválido." }, { status: 400 });
    }

    const [doc, signer] = await Promise.all([
      getContractDocumentByIdInternal(ctx.companyId, id),
      getSignerByIdInternal(ctx.companyId, signerId),
    ]);

    if (!doc || !signer || signer.documentId !== doc.id) {
      return NextResponse.json({ error: "Registro não encontrado." }, { status: 404 });
    }

    const key = kind === "selfie" ? signer.selfieImageKey : signer.idDocImageKey;
    if (!key) {
      return NextResponse.json({ error: "Evidência não coletada para este signatário." }, { status: 404 });
    }

    const decrypted = await downloadDecryptedContractKycImage(key);
    const mime = detectImageMime(decrypted);

    return new NextResponse(new Uint8Array(decrypted), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `inline; filename="${doc.code}-${kind}.jpg"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    }
    console.error("[contracts/documents/kyc]", err);
    return NextResponse.json({ error: "Erro ao carregar evidência KYC." }, { status: 500 });
  }
}
