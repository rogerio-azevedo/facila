import { NextResponse } from "next/server";

import {
  loadBoletoPdfBufferForReceivable,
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

  if (!loaded) {
    return NextResponse.json({ error: "Fatura não encontrada." }, { status: 404 });
  }

  const boleto = await loadBoletoPdfBufferForReceivable(loaded.receivable);
  if (!boleto) {
    return NextResponse.json({ error: "PDF do boleto não disponível." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(boleto.buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${boleto.filename}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
