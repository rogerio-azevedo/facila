import { NextResponse } from "next/server";

import { publicVerifyOtpSchema } from "@/schemas/contract-document-signers";
import {
  requestSignerOtpService,
  verifySignerOtpService,
} from "@/server/contracts/signature-engine-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? null;
  return request.headers.get("x-real-ip") ?? null;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const ipAddress = extractIp(request);
  const userAgent = request.headers.get("user-agent")?.slice(0, 500) ?? null;

  if (body.action === "request") {
    const res = await requestSignerOtpService({
      publicToken: token,
      ipAddress,
      userAgent,
    });
    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json(res, { status: 200 });
  }

  if (body.action === "verify") {
    const parsed = publicVerifyOtpSchema.safeParse({
      token,
      code: body.code,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Código inválido." },
        { status: 400 },
      );
    }

    const res = await verifySignerOtpService({
      publicToken: parsed.data.token,
      code: parsed.data.code,
      ipAddress,
      userAgent,
    });
    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json(res, { status: 200 });
  }

  return NextResponse.json({ error: "Ação OTP inválida." }, { status: 400 });
}
