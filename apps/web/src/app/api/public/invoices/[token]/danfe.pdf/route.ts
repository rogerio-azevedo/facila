import { NextResponse } from "next/server";

import {
  loadDanfePdfBufferForProductInvoice,
  loadPublicReceivableByToken,
} from "@/server/billing/invoice-documents";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { token } = await context.params;
  const loaded = await loadPublicReceivableByToken(token);

  if (
    !loaded ||
    !loaded.productInvoice ||
    loaded.productInvoice.status !== "authorized"
  ) {
    return NextResponse.json({ error: "DANFE não disponível." }, { status: 404 });
  }

  const danfe = await loadDanfePdfBufferForProductInvoice(loaded.productInvoice);
  if (!danfe) {
    return NextResponse.json({ error: "PDF da NF-e não encontrado." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(danfe.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${danfe.filename}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
