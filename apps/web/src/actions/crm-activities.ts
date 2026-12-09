"use server";

import { revalidatePath } from "next/cache";

import { crmActivitySchema, crmCompleteActivitySchema } from "@/schemas/crm-activities";
import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import {
  createCrmActivityInternal,
  getCrmActivityByIdInternal,
  updateCrmActivityInternal,
} from "@/server/dal/crm-activities";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import {
  getCrmOpportunityByIdInternal,
  touchFirstContactIfMissingInternal,
} from "@/server/dal/crm-opportunities";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function createCrmActivityAction(
  input: unknown,
): Promise<{ success: true; activityId: string } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmActivitySchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados da atividade inválidos.",
    };
  }

  const account = await getCrmAccountByIdInternal(ctx.companyId, parsed.data.accountId);
  if (!account) {
    return { success: false, error: "Ficha comercial não encontrada." };
  }
  if (!canActorAccessCrmOwner(ctx, account.ownerUserId)) {
    return { success: false, error: "Sem permissão para registrar atividade nesta ficha." };
  }

  if (parsed.data.opportunityId) {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, parsed.data.opportunityId);
    if (!opp || opp.accountId !== account.id) {
      return { success: false, error: "Negociação não encontrada para esta ficha." };
    }
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false, error: "Sem permissão para registrar atividade nesta negociação." };
    }
  }

  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const now = new Date();
  const dueAt = parsed.data.dueAt ? new Date(parsed.data.dueAt) : null;
  const isCompletedNow = parsed.data.status === "completed" || parsed.data.type === "note";

  const created = await db.transaction(async (tx) => {
    const activity = await createCrmActivityInternal(
      ctx.companyId,
      {
        accountId: parsed.data.accountId,
        opportunityId: parsed.data.opportunityId ?? null,
        ownerUserId: parsed.data.ownerUserId ?? ctx.userId,
        type: parsed.data.type,
        status: isCompletedNow ? "completed" : "pending",
        title: parsed.data.title,
        dueAt: dueAt && !Number.isNaN(dueAt.getTime()) ? dueAt : null,
        completedAt: isCompletedNow ? now : null,
        outcome: parsed.data.outcome ?? null,
        notes: parsed.data.notes ?? null,
        aiVoiceTranscript: parsed.data.aiVoiceTranscript ?? null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    if (
      isCompletedNow &&
      parsed.data.opportunityId &&
      ["call", "whatsapp", "email", "visit", "meeting"].includes(parsed.data.type)
    ) {
      await touchFirstContactIfMissingInternal(ctx.companyId, parsed.data.opportunityId, now, tx);
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: parsed.data.accountId,
        opportunityId: parsed.data.opportunityId ?? null,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: isCompletedNow ? "activity_logged" : "activity_scheduled",
        summary: isCompletedNow
          ? `Interação registrada (${parsed.data.type}): ${parsed.data.title}`
          : `Próxima ação agendada (${parsed.data.type}): ${parsed.data.title}`,
      },
      tx,
    );

    return activity;
  });

  revalidatePath("/crm");
  revalidatePath(`/crm/accounts/${parsed.data.accountId}`);
  if (parsed.data.opportunityId) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
  }
  return { success: true, activityId: created.id };
}

/**
 * Conclui uma atividade e, opcionalmente, já agenda a próxima ação na mesma transação
 * ("Concluir & Agendar Próxima" — padrão Pipedrive Activity-Based Selling).
 */
export async function completeCrmActivityAction(input: {
  activityId: string;
  outcome?: string | null;
  notes?: string | null;
  nextAction?: {
    type: "call" | "whatsapp" | "email" | "visit" | "meeting" | "task";
    title: string;
    dueAt: string;
  } | null;
}): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmCompleteActivitySchema.safeParse({
    activityId: input.activityId,
    outcome: input.outcome,
    notes: input.notes,
  });
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos para concluir atividade." };
  }

  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const existing = await getCrmActivityByIdInternal(ctx.companyId, parsed.data.activityId);
  if (!existing) return { success: false, error: "Atividade não encontrada." };
  if (!can(ctx, "crm:manage-team") && existing.ownerUserId && existing.ownerUserId !== ctx.userId) {
    return { success: false, error: "Sem permissão para concluir atividade de outro usuário." };
  }

  const now = new Date();

  await db.transaction(async (tx) => {
    await updateCrmActivityInternal(
      ctx.companyId,
      existing.id,
      {
        status: "completed",
        completedAt: now,
        outcome: parsed.data.outcome ?? existing.outcome ?? "completed",
        notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
      },
      tx,
    );

    if (
      existing.opportunityId &&
      ["call", "whatsapp", "email", "visit", "meeting"].includes(existing.type)
    ) {
      await touchFirstContactIfMissingInternal(ctx.companyId, existing.opportunityId, now, tx);
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: existing.accountId,
        opportunityId: existing.opportunityId,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: "activity_completed",
        summary: `Atividade concluída: ${existing.title}${
          parsed.data.outcome ? ` (${parsed.data.outcome})` : ""
        }.`,
      },
      tx,
    );

    if (input.nextAction && input.nextAction.title.trim()) {
      const nextDue = new Date(input.nextAction.dueAt);
      await createCrmActivityInternal(
        ctx.companyId,
        {
          accountId: existing.accountId,
          opportunityId: existing.opportunityId,
          ownerUserId: existing.ownerUserId ?? ctx.userId,
          type: input.nextAction.type,
          status: "pending",
          title: input.nextAction.title.trim(),
          dueAt: Number.isNaN(nextDue.getTime()) ? null : nextDue,
          createdByUserId: ctx.userId,
        },
        tx,
      );
    }
  });

  revalidatePath("/crm");
  revalidatePath(`/crm/accounts/${existing.accountId}`);
  if (existing.opportunityId) {
    revalidatePath(`/crm/opportunities/${existing.opportunityId}`);
  }
  return { success: true };
}

export async function cancelCrmActivityAction(
  activityId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const existing = await getCrmActivityByIdInternal(ctx.companyId, activityId);
  if (!existing) return { success: false, error: "Atividade não encontrada." };
  if (!canActorAccessCrmOwner(ctx, existing.ownerUserId)) {
    return { success: false, error: "Sem permissão para cancelar atividade de outro usuário." };
  }

  await updateCrmActivityInternal(ctx.companyId, activityId, { status: "canceled" });
  revalidatePath("/crm");
  revalidatePath(`/crm/accounts/${existing.accountId}`);
  if (existing.opportunityId) {
    revalidatePath(`/crm/opportunities/${existing.opportunityId}`);
  }
  return { success: true };
}
