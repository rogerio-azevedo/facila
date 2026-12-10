import { NextResponse } from "next/server";

import {
  publicProposalAcceptSchema,
  publicProposalRejectSchema,
} from "@/schemas/crm-proposals";
import {
  acceptPublicProposalService,
  rejectPublicProposalService,
} from "@/server/crm/proposals-service";

export const dynamic = "force-dynamic";

function extractClientIp(request: Request): string | null {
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

  const decision = body.decision;

  if (decision === "accept") {
    const parsed = publicProposalAcceptSchema.safeParse({
      token,
      acceptedByName: body.acceptedByName,
      acceptedByDocument: body.acceptedByDocument,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Informe seu nome para aprovar." },
        { status: 400 },
      );
    }

    const res = await acceptPublicProposalService({
      token: parsed.data.token,
      acceptedByName: parsed.data.acceptedByName,
      acceptedByDocument: parsed.data.acceptedByDocument ?? null,
      ipAddress: extractClientIp(request),
    });

    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json(res, { status: 200 });
  }

  if (decision === "reject") {
    const parsed = publicProposalRejectSchema.safeParse({
      token,
      reason: body.reason,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Descreva o ajuste desejado." },
        { status: 400 },
      );
    }

    const res = await rejectPublicProposalService(parsed.data);
    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json(res, { status: 200 });
  }

  return NextResponse.json({ error: "Decisão inválida." }, { status: 400 });
}
