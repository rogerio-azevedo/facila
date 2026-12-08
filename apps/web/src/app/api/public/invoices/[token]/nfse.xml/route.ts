import { NextResponse } from "next/server";

import {
  loadNfseXmlBufferForServiceInvoice,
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
    return NextResponse.json({ error: "XML da NFS-e não disponível." }, { status: 404 });
  }

  const xml = await loadNfseXmlBufferForServiceInvoice(loaded.invoice);
  if (!xml) {
    return NextResponse.json({ error: "Arquivo XML não encontrado." }, { status: 404 });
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
