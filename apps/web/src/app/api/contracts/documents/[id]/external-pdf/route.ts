import { NextResponse } from "next/server";

import { auth } from "@/server/auth";
import { attachExternalPdfToDocumentService } from "@/server/contracts/documents-service";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const [ctx, session] = await Promise.all([requireCompanyContext(), auth()]);
    const { id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Selecione um arquivo PDF." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const actorLabel = session?.user?.name || session?.user?.email || null;
    const res = await attachExternalPdfToDocumentService(
      ctx,
      {
        documentId: id,
        fileName: file.name || "documento.pdf",
        pdfBuffer: buffer,
      },
      actorLabel,
    );

    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }

    return NextResponse.json(
      {
        success: true,
        fileName: res.document.originalFileName,
        fileSize: res.document.originalFileSize,
        sha256: res.document.originalSha256,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    }
    console.error("[contracts/documents/external-pdf]", err);
    return NextResponse.json({ error: "Falha ao anexar PDF." }, { status: 500 });
  }
}
