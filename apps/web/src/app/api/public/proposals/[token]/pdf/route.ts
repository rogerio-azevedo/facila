import { NextResponse } from "next/server";

import { renderProposalPdfBuffer } from "@/server/crm/proposal-pdf";
import { loadPublicProposalByToken } from "@/server/crm/proposals-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const loaded = await loadPublicProposalByToken(token, { recordView: false });

  if (!loaded) {
    return NextResponse.json({ error: "Proposta não encontrada." }, { status: 404 });
  }

  const pdfBuffer = await renderProposalPdfBuffer(loaded);
  const safeFilename = `${loaded.proposal.code.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safeFilename}"`,
      "Cache-Control": "no-store",
    },
  });
}
