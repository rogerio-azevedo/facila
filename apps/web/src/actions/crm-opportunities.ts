"use server";

import { revalidatePath } from "next/cache";

import {
  crmLoseOpportunitySchema,
  crmMoveStageSchema,
  crmOpportunitySchema,
  crmReopenOpportunitySchema,
  crmWinOpportunitySchema,
} from "@/schemas/crm-opportunities";
import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { winOpportunityService } from "@/server/crm/win-opportunity-service";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { listCrmLossReasonsInternal } from "@/server/dal/crm-loss-reasons";
import {
  createCrmOpportunityInternal,
  getCrmOpportunityByIdInternal,
  updateCrmOpportunityVersionedInternal,
} from "@/server/dal/crm-opportunities";
import {
  getCrmPipelineStageByIdInternal,
  listCrmPipelineStagesInternal,
} from "@/server/dal/crm-pipeline-stages";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function createCrmOpportunityForAccountAction(
  input: unknown,
): Promise<{ success: true; opportunityId: string } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  const bundle = await assertCrmEnabledForCompany(ctx.companyId);
  const parsed = crmOpportunitySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados da negociação inválidos.",
    };
  }

  const defaultPipeline = bundle.pipelines.find((p) => p.isDefault) ?? bundle.pipelines[0]!;
  const pipelineId = parsed.data.pipelineId ?? defaultPipeline.id;
  const openStages = bundle.stages
    .filter((s) => s.pipelineId === pipelineId && s.kind === "open")
    .sort((a, b) => a.position - b.position);
  const stageId =
    parsed.data.stageId && openStages.some((s) => s.id === parsed.data.stageId)
      ? parsed.data.stageId
      : openStages[0]?.id;

  if (!stageId) {
    return { success: false, error: "Nenhuma etapa aberta encontrada neste funil." };
  }

  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const ownerUserId = can(ctx, "crm:manage-team")
    ? (parsed.data.ownerUserId ?? ctx.userId)
    : ctx.userId;

  const created = await db.transaction(async (tx) => {
    const account = await getCrmAccountByIdInternal(ctx.companyId, parsed.data.accountId, tx);
    if (!account) {
      return { success: false as const, error: "Ficha comercial não encontrada." };
    }
    if (!canActorAccessCrmOwner(ctx, account.ownerUserId)) {
      return {
        success: false as const,
        error: "Sem permissão para criar negociação nesta ficha comercial.",
      };
    }

    const opp = await createCrmOpportunityInternal(
      ctx.companyId,
      {
        pipelineId,
        stageId,
        accountId: account.id,
        ownerUserId,
        title: parsed.data.title,
        saleType: parsed.data.saleType,
        isInboxLead: parsed.data.isInboxLead,
        estimatedOneTimeAmount:
          parsed.data.estimatedOneTimeAmount !== null &&
          parsed.data.estimatedOneTimeAmount !== undefined
            ? parsed.data.estimatedOneTimeAmount.toFixed(2)
            : null,
        estimatedMrrAmount:
          parsed.data.estimatedMrrAmount !== null && parsed.data.estimatedMrrAmount !== undefined
            ? parsed.data.estimatedMrrAmount.toFixed(2)
            : null,
        expectedCloseDate: parsed.data.expectedCloseDate?.trim()
          ? new Date(`${parsed.data.expectedCloseDate}T12:00:00Z`)
          : null,
        origin: parsed.data.origin,
        notes: parsed.data.notes ?? null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: "opportunity_created",
        summary: `Nova negociação "${opp.title}" criada.`,
      },
      tx,
    );

    return { success: true as const, opportunityId: opp.id };
  });

  if (!created.success) {
    return created;
  }

  revalidatePath("/crm");
  revalidatePath(`/crm/accounts/${parsed.data.accountId}`);
  return { success: true, opportunityId: created.opportunityId };
}

export async function moveOpportunityStageAction(
  input: unknown,
): Promise<{ success: true; version: number } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmMoveStageSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos para mover etapa." };
  }

  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const res = await db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, parsed.data.opportunityId, tx);
    if (!opp) return { success: false as const, error: "Negociação não encontrada." };
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false as const, error: "Sem permissão para mover esta negociação." };
    }
    if (opp.status !== "open") {
      return {
        success: false as const,
        error: "Negociações fechadas não podem ser arrastadas diretamente.",
      };
    }

    const targetStage = await getCrmPipelineStageByIdInternal(
      ctx.companyId,
      parsed.data.targetStageId,
      tx,
    );
    if (!targetStage || targetStage.pipelineId !== opp.pipelineId) {
      return { success: false as const, error: "Etapa de destino inválida para este funil." };
    }
    if (targetStage.kind !== "open") {
      return {
        success: false as const,
        error: "Use a confirmação explícita de Ganho ou Perda para fechar a negociação.",
      };
    }

    if (opp.stageId === targetStage.id && !opp.isInboxLead) {
      return { success: true as const, version: opp.version, accountId: opp.accountId };
    }

    const previousStage = await getCrmPipelineStageByIdInternal(ctx.companyId, opp.stageId, tx);
    const updated = await updateCrmOpportunityVersionedInternal(
      ctx.companyId,
      opp.id,
      parsed.data.version,
      {
        stageId: targetStage.id,
        isInboxLead: false,
        stageEnteredAt: new Date(),
      },
      tx,
    );

    if (!updated) {
      return {
        success: false as const,
        error: "Esta negociação foi atualizada por outra pessoa. Recarregue a tela.",
      };
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: "stage_changed",
        summary: `Etapa alterada de "${previousStage?.name ?? "Anterior"}" para "${targetStage.name}".`,
        metadata: { fromStageId: opp.stageId, toStageId: targetStage.id },
      },
      tx,
    );

    return { success: true as const, version: updated.version, accountId: opp.accountId };
  });

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath(`/crm/accounts/${res.accountId}`);
    return { success: true, version: res.version };
  }
  return res;
}

export async function winOpportunityAction(input: unknown) {
  const ctx = await requireCompanyContext();
  const parsed = crmWinOpportunitySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para fechar venda.",
      code: "invalid_document" as const,
    };
  }

  const session = await auth();
  const res = await winOpportunityService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath("/crm/analytics");
    revalidatePath("/clients");
  }
  return res;
}

export async function loseOpportunityAction(
  input: unknown,
): Promise<{ success: true; version: number } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmLoseOpportunitySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Informe o motivo da perda.",
    };
  }

  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const res = await db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, parsed.data.opportunityId, tx);
    if (!opp) return { success: false as const, error: "Negociação não encontrada." };
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false as const, error: "Sem permissão para encerrar esta negociação." };
    }
    if (opp.status === "won") {
      return {
        success: false as const,
        error: "Vendas já marcadas como ganhas não podem ser alteradas para perdida.",
      };
    }

    const [stages, reasons] = await Promise.all([
      listCrmPipelineStagesInternal(ctx.companyId, opp.pipelineId, tx),
      listCrmLossReasonsInternal(ctx.companyId, false, tx),
    ]);
    const lostStage = stages.find((s) => s.kind === "lost");
    const reason = reasons.find((r) => r.id === parsed.data.lossReasonId);
    if (!lostStage || !reason) {
      return { success: false as const, error: "Motivo de perda ou etapa inválida." };
    }

    const now = new Date();
    const updated = await updateCrmOpportunityVersionedInternal(
      ctx.companyId,
      opp.id,
      parsed.data.version,
      {
        stageId: lostStage.id,
        status: "lost",
        isInboxLead: false,
        lossReasonId: reason.id,
        lossNotes: parsed.data.lossNotes?.trim() || null,
        stageEnteredAt: now,
        lostAt: now,
      },
      tx,
    );

    if (!updated) {
      return {
        success: false as const,
        error: "Conflito de edição concorrente. Recarregue e tente novamente.",
      };
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: "opportunity_lost",
        summary: `Negociação marcada como perdida. Motivo: ${reason.name}.`,
        metadata: {
          previousStageId: opp.stageId,
          lossReasonId: reason.id,
          lossReasonName: reason.name,
        },
      },
      tx,
    );

    return { success: true as const, version: updated.version, accountId: opp.accountId };
  });

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath(`/crm/accounts/${res.accountId}`);
    revalidatePath("/crm/analytics");
    return { success: true, version: res.version };
  }
  return res;
}

export async function reopenLostOpportunityAction(
  input: unknown,
): Promise<{ success: true; version: number } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmReopenOpportunitySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos para reabrir negociação." };
  }

  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const res = await db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, parsed.data.opportunityId, tx);
    if (!opp) return { success: false as const, error: "Negociação não encontrada." };
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false as const, error: "Sem permissão para reabrir esta negociação." };
    }
    if (opp.status !== "lost") {
      return {
        success: false as const,
        error: "Apenas negociações perdidas podem ser reabertas.",
      };
    }

    const stages = await listCrmPipelineStagesInternal(ctx.companyId, opp.pipelineId, tx);
    const openStages = stages.filter((s) => s.kind === "open").sort((a, b) => a.position - b.position);
    const targetStage =
      (parsed.data.targetStageId && openStages.find((s) => s.id === parsed.data.targetStageId)) ||
      openStages[0];

    if (!targetStage) {
      return { success: false as const, error: "Etapa de reabertura não encontrada." };
    }

    const updated = await updateCrmOpportunityVersionedInternal(
      ctx.companyId,
      opp.id,
      parsed.data.version,
      {
        stageId: targetStage.id,
        status: "open",
        stageEnteredAt: new Date(),
        lostAt: null,
      },
      tx,
    );

    if (!updated) {
      return { success: false as const, error: "Conflito de edição. Recarregue a página." };
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: "opportunity_reopened",
        summary: `Negociação perdida reaberta na etapa "${targetStage.name}"${
          parsed.data.reason?.trim() ? ` (${parsed.data.reason.trim()})` : ""
        }.`,
        metadata: { targetStageId: targetStage.id },
      },
      tx,
    );

    return { success: true as const, version: updated.version, accountId: opp.accountId };
  });

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath(`/crm/accounts/${res.accountId}`);
    return { success: true, version: res.version };
  }
  return res;
}

export async function updateOpportunityDetailsAction(
  opportunityId: string,
  version: number,
  input: {
    title?: string;
    saleType?: "product" | "one_time_service" | "recurring_service" | "mixed";
    estimatedOneTimeAmount?: number | null;
    estimatedMrrAmount?: number | null;
    expectedCloseDate?: string | null;
    origin?: string;
    ownerUserId?: string | null;
    notes?: string | null;
    isInboxLead?: boolean;
  },
): Promise<{ success: true; version: number } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const opp = await getCrmOpportunityByIdInternal(ctx.companyId, opportunityId);
  if (!opp) return { success: false, error: "Negociação não encontrada." };
  if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
    return { success: false, error: "Sem permissão para editar esta negociação." };
  }

  const nextOwner =
    input.ownerUserId !== undefined
      ? can(ctx, "crm:manage-team")
        ? input.ownerUserId
        : !opp.ownerUserId && input.ownerUserId === ctx.userId
          ? ctx.userId
          : opp.ownerUserId
      : undefined;

  const updated = await updateCrmOpportunityVersionedInternal(ctx.companyId, opportunityId, version, {
    ...(input.title !== undefined ? { title: input.title.trim() } : {}),
    ...(input.saleType !== undefined ? { saleType: input.saleType } : {}),
    ...(input.estimatedOneTimeAmount !== undefined
      ? {
          estimatedOneTimeAmount:
            input.estimatedOneTimeAmount !== null ? input.estimatedOneTimeAmount.toFixed(2) : null,
        }
      : {}),
    ...(input.estimatedMrrAmount !== undefined
      ? {
          estimatedMrrAmount:
            input.estimatedMrrAmount !== null ? input.estimatedMrrAmount.toFixed(2) : null,
        }
      : {}),
    ...(input.expectedCloseDate !== undefined
      ? {
          expectedCloseDate: input.expectedCloseDate?.trim()
            ? new Date(`${input.expectedCloseDate}T12:00:00Z`)
            : null,
        }
      : {}),
    ...(input.origin !== undefined ? { origin: input.origin } : {}),
    ...(nextOwner !== undefined ? { ownerUserId: nextOwner } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.isInboxLead !== undefined ? { isInboxLead: input.isInboxLead } : {}),
  });

  if (!updated) {
    return { success: false, error: "Conflito de edição concorrente. Recarregue a página." };
  }

  revalidatePath("/crm");
  revalidatePath(`/crm/opportunities/${opportunityId}`);
  revalidatePath(`/crm/accounts/${opp.accountId}`);
  return { success: true, version: updated.version };
}
