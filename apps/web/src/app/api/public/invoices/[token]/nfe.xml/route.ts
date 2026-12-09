import { NextResponse } from "next/server";

import {
  loadNfeXmlBufferForProductInvoice,
  loadPublicReceivableByToken,
} from "@/server/billing/invoice-documents";

export const runtime = "nodejs";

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
    return NextResponse.json({ error: "XML NF-e não disponível." }, { status: 404 });
  }

  const xml = await loadNfeXmlBufferForProductInvoice(loaded.productInvoice);
  if (!xml) {
    return NextResponse.json({ error: "XML da NF-e não encontrado." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(xml.buffer), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${xml.filename}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
