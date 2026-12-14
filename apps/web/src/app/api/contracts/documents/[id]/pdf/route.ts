import { NextResponse } from "next/server";

import { resolveTiptapDocWithContext } from "@/lib/contract-variables";
import { buildContractRenderContext } from "@/server/contracts/context-builder";
import { renderContractContentPdfBuffer } from "@/server/contracts/document-pdf";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getContractDocumentByIdInternal } from "@/server/dal/contract-documents";
import { can } from "@/server/policies";
import { downloadContractDocumentBuffer } from "@/server/storage/r2-contract-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "contract-documents:read") && !can(ctx, "contract-documents:follow-up")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await context.params;
    const url = new URL(request.url);
    const variant = url.searchParams.get("variant") || "auto";

    const doc = await getContractDocumentByIdInternal(ctx.companyId, id);
    if (!doc) {
      return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
    }

    // 1. Documento concluído → baixa PDF final assinado do R2
    if ((variant === "signed" || variant === "auto") && doc.signedFileKey) {
      const pdfBuf = await downloadContractDocumentBuffer(doc.signedFileKey);
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${doc.signedFileName || `${doc.code}-assinado.pdf`}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // 2. Documento congelado ou PDF externo anexado → baixa PDF original do R2
    if (doc.originalFileKey) {
      const pdfBuf = await downloadContractDocumentBuffer(doc.originalFileKey);
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${doc.originalFileName || `${doc.code}.pdf`}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // 3. Rascunho de modelo → gera prévia PDF com marca d'água na hora
    if (doc.sourceMode === "template" && doc.editorContentJson) {
      const renderCtx = await buildContractRenderContext({
        companyId: ctx.companyId,
        documentCode: doc.code,
        contractId: doc.contractId,
        clientId: doc.clientId,
        proposalId: doc.proposalId,
        salesOrderId: doc.salesOrderId,
        serviceOrderId: doc.serviceOrderId,
        readjustmentId: doc.readjustmentId,
        customFields: doc.customFieldValuesJson,
      });
      const resolvedDoc = resolveTiptapDocWithContext(doc.editorContentJson, renderCtx);
      const pdfBuf = await renderContractContentPdfBuffer({
        title: doc.title,
        code: doc.code,
        verificationCode: doc.verificationCode,
        companyName: renderCtx.company.legalName || renderCtx.company.name,
        companySubtitle: doc.pageSettingsJson?.headerSubtitle || doc.title,
        contentJson: resolvedDoc,
        pageSettings: doc.pageSettingsJson,
        isDraftWatermark: true,
      });

      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${doc.code}-minuta.pdf"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    return NextResponse.json(
      { error: "Nenhum PDF gerado ou anexado para este documento ainda." },
      { status: 404 },
    );
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    }
    console.error("[contracts/documents/pdf]", err);
    return NextResponse.json({ error: "Erro ao gerar PDF." }, { status: 500 });
  }
}
