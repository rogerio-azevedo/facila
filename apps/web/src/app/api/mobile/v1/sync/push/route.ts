import type { MobileSyncPushResponse } from "@facila/shared";
import { NextResponse } from "next/server";

import { mobileSyncPushSchema } from "@/schemas/mobile-sync-mutations";
import { touchMobileSessionSync } from "@/server/dal/mobile-sessions";
import { authenticateMobileRequest, MobileAuthError } from "@/server/mobile/auth";
import { applyMobileSyncMutations } from "@/server/mobile/sync-push-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const actor = await authenticateMobileRequest(request);
    const body: unknown = await request.json();
    const parsed = mobileSyncPushSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Payload de sincronização inválido." },
        { status: 400 },
      );
    }

    const results = await applyMobileSyncMutations(actor, parsed.data.mutations);
    await touchMobileSessionSync(actor.sessionId);

    const response: MobileSyncPushResponse = {
      serverTime: new Date().toISOString(),
      results,
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erro ao enviar mutações." },
      { status: 500 },
    );
  }
}
