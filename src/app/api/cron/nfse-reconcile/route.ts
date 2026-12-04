import { NextResponse } from "next/server";

import { reconcileAllPendingNfseInternal } from "@/server/nfse/reconcile-service-invoice";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await reconcileAllPendingNfseInternal();

  return NextResponse.json({
    ok: true,
    ...summary,
  });
}
