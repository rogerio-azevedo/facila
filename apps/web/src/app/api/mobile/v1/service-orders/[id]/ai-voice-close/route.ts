import { NextResponse } from "next/server";

import {
  runVoiceCloseForServiceOrder,
  VoiceCloseServiceError,
} from "@/server/ai/voice-close-service";
import { authenticateMobileRequest, MobileAuthError } from "@/server/mobile/auth";
import { downloadServiceOrderAttachmentBuffer } from "@/server/storage/r2-service-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const actor = await authenticateMobileRequest(request);
    const { id } = await params;

    const contentType = request.headers.get("content-type") || "";
    let audioBuffer: Buffer;
    let mimeType = "audio/mp4";
    let durationSeconds: number | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const audio = formData.get("audio");
      const durationRaw = formData.get("durationSeconds");

      if (!(audio instanceof File)) {
        return NextResponse.json(
          { error: "Envie o áudio no campo 'audio'." },
          { status: 400 },
        );
      }

      audioBuffer = Buffer.from(await audio.arrayBuffer());
      mimeType = audio.type || "audio/mp4";
      durationSeconds =
        typeof durationRaw === "string" && Number.isFinite(Number(durationRaw))
          ? Math.max(0, Math.round(Number(durationRaw)))
          : null;
    } else {
      const body = (await request.json()) as {
        fileKey?: string;
        mimeType?: string;
        durationSeconds?: number;
      };
      if (!body.fileKey) {
        return NextResponse.json(
          { error: "Informe 'fileKey' (R2) ou envie multipart/form-data." },
          { status: 400 },
        );
      }

      const downloaded = await downloadServiceOrderAttachmentBuffer(
        body.fileKey,
        actor.companyId,
      );
      audioBuffer = downloaded.buffer;
      mimeType = body.mimeType || downloaded.mimeType;
      durationSeconds =
        typeof body.durationSeconds === "number" && Number.isFinite(body.durationSeconds)
          ? Math.max(0, Math.round(body.durationSeconds))
          : null;
    }

    const result = await runVoiceCloseForServiceOrder({
      actor,
      serviceOrderId: id,
      audioBuffer,
      mimeType,
      durationSeconds,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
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
            : "Erro ao processar fechamento por voz mobile.",
      },
      { status: 500 },
    );
  }
}
