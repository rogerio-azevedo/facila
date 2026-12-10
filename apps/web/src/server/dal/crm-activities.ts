import "server-only";

import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmActivities } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmActivityRecord = typeof crmActivities.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmActivities(filters?: {
  accountId?: string;
  opportunityId?: string;
  ownerUserId?: string;
  status?: "pending" | "completed" | "canceled";
  limit?: number;
}): Promise<CrmActivityRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(crmActivities.companyId, ctx.companyId)];
  if (!can(ctx, "crm:manage-team") && !filters?.accountId && !filters?.opportunityId) {
    conditions.push(
      or(eq(crmActivities.ownerUserId, ctx.userId), isNull(crmActivities.ownerUserId))!,
    );
  }
  if (filters?.accountId) conditions.push(eq(crmActivities.accountId, filters.accountId));
  if (filters?.opportunityId) {
    conditions.push(eq(crmActivities.opportunityId, filters.opportunityId));
  }
  if (filters?.ownerUserId) conditions.push(eq(crmActivities.ownerUserId, filters.ownerUserId));
  if (filters?.status) conditions.push(eq(crmActivities.status, filters.status));

  return db
    .select()
    .from(crmActivities)
    .where(and(...conditions))
    .orderBy(
      filters?.status === "pending"
        ? asc(crmActivities.dueAt)
        : desc(crmActivities.createdAt),
    )
    .limit(filters?.limit ?? 200);
}

export async function listPendingCrmActivitiesByOpportunityIds(
  opportunityIds: string[],
): Promise<CrmActivityRecord[]> {
  if (opportunityIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmActivities)
    .where(
      and(
        eq(crmActivities.companyId, ctx.companyId),
        inArray(crmActivities.opportunityId, opportunityIds),
        eq(crmActivities.status, "pending"),
      ),
    )
    .orderBy(asc(crmActivities.dueAt));
}

export async function getCrmActivityByIdInternal(
  companyId: string,
  activityId: string,
  tx?: DbTransaction,
): Promise<CrmActivityRecord | null> {
  const row = await dbOrTx(tx).query.crmActivities.findFirst({
    where: and(eq(crmActivities.id, activityId), eq(crmActivities.companyId, companyId)),
  });
  return row ?? null;
}

export async function createCrmActivityInternal(
  companyId: string,
  input: {
    accountId: string;
    opportunityId?: string | null;
    ownerUserId?: string | null;
    type: "call" | "whatsapp" | "email" | "visit" | "meeting" | "task" | "note";
    status: "pending" | "completed" | "canceled";
    title: string;
    dueAt?: Date | null;
    completedAt?: Date | null;
    outcome?: string | null;
    notes?: string | null;
    aiVoiceTranscript?: string | null;
    createdByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<CrmActivityRecord> {
  const [created] = await dbOrTx(tx)
    .insert(crmActivities)
    .values({
      companyId,
      accountId: input.accountId,
      opportunityId: input.opportunityId ?? null,
      ownerUserId: input.ownerUserId ?? null,
      type: input.type,
      status: input.status,
      title: input.title,
      dueAt: input.dueAt ?? null,
      completedAt: input.completedAt ?? null,
      outcome: input.outcome ?? null,
      notes: input.notes ?? null,
      aiVoiceTranscript: input.aiVoiceTranscript ?? null,
      createdByUserId: input.createdByUserId ?? null,
    })
    .returning();
  return created;
}

export async function updateCrmActivityInternal(
  companyId: string,
  activityId: string,
  patch: Partial<{
    status: "pending" | "completed" | "canceled";
    dueAt: Date | null;
    completedAt: Date | null;
    outcome: string | null;
    notes: string | null;
    title: string;
  }>,
  tx?: DbTransaction,
): Promise<CrmActivityRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(crmActivities)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(crmActivities.id, activityId), eq(crmActivities.companyId, companyId)))
    .returning();
  return updated ?? null;
}
