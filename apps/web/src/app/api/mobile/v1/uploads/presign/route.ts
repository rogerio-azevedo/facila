import { NextResponse } from "next/server";

import { mobilePresignUploadSchema } from "@/schemas/mobile-sync-mutations";
import { getServiceOrderForActorInternal } from "@/server/dal/service-orders";
import { authenticateMobileRequest, MobileAuthError } from "@/server/mobile/auth";
import { createServiceOrderPresignedUploadUrl } from "@/server/storage/r2-service-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const actor = await authenticateMobileRequest(request);
    const body: unknown = await request.json();
    const parsed = mobilePresignUploadSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados de upload inválidos." },
        { status: 400 },
      );
    }

    const order = await getServiceOrderForActorInternal(
      parsed.data.serviceOrderId,
      actor,
    );
    if (!order) {
      return NextResponse.json(
        { error: "Ordem de serviço não encontrada ou sem permissão." },
        { status: 404 },
      );
    }

    const presigned = await createServiceOrderPresignedUploadUrl({
      companyId: actor.companyId,
      serviceOrderId: order.id,
      fileName: parsed.data.fileName,
      mimeType: parsed.data.mimeType,
      fileSize: parsed.data.fileSize,
    });

    return NextResponse.json(
      {
        uploadUrl: presigned.uploadUrl,
        fileKey: presigned.fileKey,
        method: "PUT",
        headers: {
          "Content-Type": parsed.data.mimeType,
        },
        expiresInSeconds: presigned.expiresInSeconds,
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Erro ao gerar URL de upload.",
      },
      { status: 400 },
    );
  }
}
