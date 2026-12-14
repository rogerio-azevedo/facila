import { NextResponse } from "next/server";

import { runContractsLifecycleCron } from "@/server/contracts/lifecycle-cron-service";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await runContractsLifecycleCron();
  return NextResponse.json({
    ok: true,
    ...summary,
  });
}
