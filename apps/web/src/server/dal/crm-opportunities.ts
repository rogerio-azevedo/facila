import "server-only";

import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmOpportunities } from "@/server/db/schema";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { ForbiddenError, requireCompanyContext, type CompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmOpportunityRecord = typeof crmOpportunities.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function buildOpportunityVisibility(ctx: CompanyContext) {
  if (can(ctx, "crm:manage-team")) return undefined;
  return or(eq(crmOpportunities.ownerUserId, ctx.userId), isNull(crmOpportunities.ownerUserId));
}

export async function listCrmOpportunities(filters?: {
  pipelineId?: string;
  stageId?: string;
  status?: "open" | "won" | "lost";
  ownerUserId?: string;
  accountId?: string;
  onlyInbox?: boolean;
  excludeInbox?: boolean;
  limit?: number;
}): Promise<CrmOpportunityRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(crmOpportunities.companyId, ctx.companyId),
    isNull(crmOpportunities.archivedAt),
  ];

  const visibility = buildOpportunityVisibility(ctx);
  if (visibility) conditions.push(visibility);

  if (filters?.pipelineId) conditions.push(eq(crmOpportunities.pipelineId, filters.pipelineId));
  if (filters?.stageId) conditions.push(eq(crmOpportunities.stageId, filters.stageId));
  if (filters?.status) conditions.push(eq(crmOpportunities.status, filters.status));
  if (filters?.accountId) conditions.push(eq(crmOpportunities.accountId, filters.accountId));
  if (filters?.onlyInbox) conditions.push(eq(crmOpportunities.isInboxLead, true));
  if (filters?.excludeInbox) conditions.push(eq(crmOpportunities.isInboxLead, false));

  if (filters?.ownerUserId === "unassigned") {
    conditions.push(isNull(crmOpportunities.ownerUserId));
  } else if (filters?.ownerUserId) {
    conditions.push(eq(crmOpportunities.ownerUserId, filters.ownerUserId));
  }

  return db
    .select()
    .from(crmOpportunities)
    .where(and(...conditions))
    .orderBy(desc(crmOpportunities.updatedAt))
    .limit(filters?.limit ?? 300);
}

export async function listCrmOpportunitiesByAccountIds(
  accountIds: string[],
): Promise<CrmOpportunityRecord[]> {
  if (accountIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  const conditions = [
    eq(crmOpportunities.companyId, ctx.companyId),
    inArray(crmOpportunities.accountId, accountIds),
    isNull(crmOpportunities.archivedAt),
  ];
  const visibility = buildOpportunityVisibility(ctx);
  if (visibility) conditions.push(visibility);

  return db
    .select()
    .from(crmOpportunities)
    .where(and(...conditions))
    .orderBy(desc(crmOpportunities.updatedAt));
}

export async function getCrmOpportunityById(
  opportunityId: string,
  tx?: DbTransaction,
): Promise<CrmOpportunityRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const row = await dbOrTx(tx).query.crmOpportunities.findFirst({
    where: and(
      eq(crmOpportunities.id, opportunityId),
      eq(crmOpportunities.companyId, ctx.companyId),
      isNull(crmOpportunities.archivedAt),
    ),
  });

  if (!row) return null;
  if (!canActorAccessCrmOwner(ctx, row.ownerUserId)) {
    throw new ForbiddenError();
  }
  return row;
}

export async function getCrmOpportunityByIdInternal(
  companyId: string,
  opportunityId: string,
  tx?: DbTransaction,
): Promise<CrmOpportunityRecord | null> {
  const row = await dbOrTx(tx).query.crmOpportunities.findFirst({
    where: and(
      eq(crmOpportunities.id, opportunityId),
      eq(crmOpportunities.companyId, companyId),
      isNull(crmOpportunities.archivedAt),
    ),
  });
  return row ?? null;
}

export async function findCrmOpportunityByWinIdempotencyKeyInternal(
  companyId: string,
  idempotencyKey: string,
  tx?: DbTransaction,
): Promise<CrmOpportunityRecord | null> {
  const row = await dbOrTx(tx).query.crmOpportunities.findFirst({
    where: and(
      eq(crmOpportunities.companyId, companyId),
      eq(crmOpportunities.winIdempotencyKey, idempotencyKey),
    ),
  });
  return row ?? null;
}

export async function createCrmOpportunityInternal(
  companyId: string,
  input: {
    pipelineId: string;
    stageId: string;
    accountId: string;
    ownerUserId?: string | null;
    title: string;
    saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
    isInboxLead?: boolean;
    estimatedOneTimeAmount?: string | null;
    estimatedMrrAmount?: string | null;
    expectedCloseDate?: Date | null;
    origin?: string;
    notes?: string | null;
    createdByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<CrmOpportunityRecord> {
  const [created] = await dbOrTx(tx)
    .insert(crmOpportunities)
    .values({
      companyId,
      pipelineId: input.pipelineId,
      stageId: input.stageId,
      accountId: input.accountId,
      ownerUserId: input.ownerUserId ?? null,
      title: input.title,
      saleType: input.saleType,
      status: "open",
      isInboxLead: input.isInboxLead ?? false,
      estimatedOneTimeAmount: input.estimatedOneTimeAmount ?? null,
      estimatedMrrAmount: input.estimatedMrrAmount ?? null,
      expectedCloseDate: input.expectedCloseDate ?? null,
      origin: input.origin ?? "manual",
      notes: input.notes ?? null,
      createdByUserId: input.createdByUserId ?? null,
    })
    .returning();
  return created;
}

/**
 * Atualização com controle de concorrência otimista (`version`).
 * Retorna `null` se a versão tiver sido alterada por outra transação concorrente.
 */
export async function updateCrmOpportunityVersionedInternal(
  companyId: string,
  opportunityId: string,
  expectedVersion: number,
  patch: Partial<{
    pipelineId: string;
    stageId: string;
    ownerUserId: string | null;
    title: string;
    saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
    status: "open" | "won" | "lost";
    isInboxLead: boolean;
    estimatedOneTimeAmount: string | null;
    estimatedMrrAmount: string | null;
    expectedCloseDate: Date | null;
    origin: string;
    notes: string | null;
    conversionStatus: "none" | "pending_registration" | "linked";
    conversionPendingReason: string | null;
    lossReasonId: string | null;
    lossNotes: string | null;
    winIdempotencyKey: string | null;
    stageEnteredAt: Date;
    firstContactAt: Date | null;
    wonAt: Date | null;
    lostAt: Date | null;
    archivedAt: Date | null;
  }>,
  tx?: DbTransaction,
): Promise<CrmOpportunityRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(crmOpportunities)
    .set({
      ...patch,
      version: sql`${crmOpportunities.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(crmOpportunities.id, opportunityId),
        eq(crmOpportunities.companyId, companyId),
        eq(crmOpportunities.version, expectedVersion),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function markPendingRegistrationsLinkedForAccountInternal(
  companyId: string,
  accountId: string,
  tx?: DbTransaction,
): Promise<CrmOpportunityRecord[]> {
  return dbOrTx(tx)
    .update(crmOpportunities)
    .set({
      conversionStatus: "linked",
      conversionPendingReason: null,
      version: sql`${crmOpportunities.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(crmOpportunities.companyId, companyId),
        eq(crmOpportunities.accountId, accountId),
        eq(crmOpportunities.status, "won"),
        eq(crmOpportunities.conversionStatus, "pending_registration"),
      ),
    )
    .returning();
}

export async function touchFirstContactIfMissingInternal(
  companyId: string,
  opportunityId: string,
  contactedAt = new Date(),
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .update(crmOpportunities)
    .set({
      firstContactAt: contactedAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(crmOpportunities.id, opportunityId),
        eq(crmOpportunities.companyId, companyId),
        isNull(crmOpportunities.firstContactAt),
      ),
    );
}
