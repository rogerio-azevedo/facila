import { NextResponse } from "next/server";

import { mobileLogoutSchema } from "@/schemas/mobile-sessions";
import {
  revokeMobileSessionById,
  revokeMobileSessionByRefreshHash,
} from "@/server/dal/mobile-sessions";
import { authenticateMobileRequest } from "@/server/mobile/auth";
import { hashRefreshToken } from "@/server/mobile/jwt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    let refreshToken: string | null = null;
    try {
      const body: unknown = await request.json();
      const parsed = mobileLogoutSchema.safeParse(body);
      if (parsed.success) {
        refreshToken = parsed.data.refreshToken ?? null;
      }
    } catch {
      // body optional on logout
    }

    if (refreshToken) {
      await revokeMobileSessionByRefreshHash(hashRefreshToken(refreshToken));
    }

    try {
      const actor = await authenticateMobileRequest(request);
      await revokeMobileSessionById(actor.sessionId, actor.userId);
    } catch {
      // Bearer token might already be expired
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch {
    return NextResponse.json({ success: true }, { status: 200 });
  }
}
