import { NextResponse } from "next/server";

import {
  loadDanfsePdfBufferForServiceInvoice,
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

  if (!loaded || !loaded.invoice || loaded.invoice.status !== "authorized") {
    return NextResponse.json({ error: "DANFSe não disponível." }, { status: 404 });
  }

  const danfse = await loadDanfsePdfBufferForServiceInvoice(loaded.invoice);
  if (!danfse) {
    return NextResponse.json({ error: "PDF da NFS-e não encontrado." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(danfse.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${danfse.filename}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
