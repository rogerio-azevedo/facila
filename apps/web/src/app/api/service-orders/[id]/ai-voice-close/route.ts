import { NextResponse } from "next/server";

import {
  runVoiceCloseForServiceOrder,
  VoiceCloseServiceError,
} from "@/server/ai/voice-close-service";
import { requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "ai-voice:use") || !can(ctx, "service-orders:field")) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }

    const { id } = await params;
    const formData = await request.formData();
    const audio = formData.get("audio");
    const durationRaw = formData.get("durationSeconds");

    if (!(audio instanceof File)) {
      return NextResponse.json(
        { error: "Envie um arquivo de áudio no campo 'audio'." },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await audio.arrayBuffer());
    const durationSeconds =
      typeof durationRaw === "string" && Number.isFinite(Number(durationRaw))
        ? Math.max(0, Math.round(Number(durationRaw)))
        : null;

    const result = await runVoiceCloseForServiceOrder({
      actor: {
        companyId: ctx.companyId,
        userId: ctx.userId,
        role: ctx.role,
      },
      serviceOrderId: id,
      audioBuffer: buffer,
      mimeType: audio.type || "audio/webm",
      durationSeconds,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof VoiceCloseServiceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status },
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Erro ao processar fechamento por voz.",
      },
      { status: 500 },
    );
  }
}
