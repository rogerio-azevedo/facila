import { NextResponse } from "next/server";

import { getSignerByPublicTokenInternal } from "@/server/dal/contract-document-signers";
import { getContractDocumentByIdInternal } from "@/server/dal/contract-documents";
import { downloadContractDocumentBuffer } from "@/server/storage/r2-contract-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const signer = await getSignerByPublicTokenInternal(token);
  if (!signer) {
    return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  }

  const doc = await getContractDocumentByIdInternal(signer.companyId, signer.documentId);
  if (!doc) {
    return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  }

  const fileKey = doc.status === "signed" && doc.signedFileKey ? doc.signedFileKey : doc.originalFileKey;
  const fileName =
    doc.status === "signed" && doc.signedFileName
      ? doc.signedFileName
      : doc.originalFileName || `${doc.code}.pdf`;

  if (!fileKey) {
    return NextResponse.json({ error: "Arquivo PDF indisponível." }, { status: 404 });
  }

  try {
    const buffer = await downloadContractDocumentBuffer(fileKey);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[public/contracts/sign/pdf]", err);
    return NextResponse.json({ error: "Falha ao carregar PDF." }, { status: 500 });
  }
}
