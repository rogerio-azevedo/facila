import { NextResponse } from "next/server";

import { reconcilePendingProductInvoicesInternal } from "@/server/nfe/emit-product-invoice";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await reconcilePendingProductInvoicesInternal(20);
  return NextResponse.json({
    ok: true,
    ...summary,
  });
}
