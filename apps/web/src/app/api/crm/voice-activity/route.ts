import { NextResponse } from "next/server";

import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { runCrmVoiceNoteAi } from "@/server/crm/voice-activity-service";
import { getCurrentContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { getCrmOpportunityByIdInternal } from "@/server/dal/crm-opportunities";
import { can } from "@/server/policies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await getCurrentContext();
  if (!ctx || ctx.kind !== "company" || !can(ctx, "crm:manage-own") || !can(ctx, "ai-voice:use")) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
  }

  try {
    await assertCrmEnabledForCompany(ctx.companyId);
    const formData = await request.formData();
    const audioFile = formData.get("audio");
    const accountId = String(formData.get("accountId") ?? "");
    const opportunityId = String(formData.get("opportunityId") ?? "") || null;
    const durationRaw = formData.get("durationSeconds");
    const durationSeconds = durationRaw ? Number(durationRaw) : null;

    if (!(audioFile instanceof File)) {
      return NextResponse.json({ error: "Arquivo de áudio não enviado." }, { status: 400 });
    }

    const account = await getCrmAccountByIdInternal(ctx.companyId, accountId);
    if (!account) {
      return NextResponse.json({ error: "Ficha comercial não encontrada." }, { status: 404 });
    }
    if (!canActorAccessCrmOwner(ctx, account.ownerUserId)) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
    }

    const opp = opportunityId
      ? await getCrmOpportunityByIdInternal(ctx.companyId, opportunityId)
      : null;
    if (opportunityId && !opp) {
      return NextResponse.json({ error: "Negociação não encontrada." }, { status: 404 });
    }
    if (opp && !canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
    }

    const buffer = Buffer.from(await audioFile.arrayBuffer());
    const result = await runCrmVoiceNoteAi({
      companyId: ctx.companyId,
      userId: ctx.userId,
      accountName: account.tradeName || account.name,
      opportunityTitle: opp?.title ?? null,
      audioBuffer: buffer,
      mimeType: audioFile.type || "audio/webm",
      durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : null,
    });

    return NextResponse.json({ success: true, data: result }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro ao processar áudio.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
