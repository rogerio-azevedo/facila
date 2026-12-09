import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmEvents } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmEventRecord = typeof crmEvents.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmEvents(filters: {
  accountId?: string;
  opportunityId?: string;
  limit?: number;
}): Promise<CrmEventRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(crmEvents.companyId, ctx.companyId)];
  if (filters.accountId) conditions.push(eq(crmEvents.accountId, filters.accountId));
  if (filters.opportunityId) conditions.push(eq(crmEvents.opportunityId, filters.opportunityId));

  return db
    .select()
    .from(crmEvents)
    .where(and(...conditions))
    .orderBy(desc(crmEvents.createdAt))
    .limit(filters.limit ?? 100);
}

export async function appendCrmEventInternal(
  companyId: string,
  input: {
    accountId?: string | null;
    opportunityId?: string | null;
    actorUserId?: string | null;
    actorLabel?: string | null;
    eventType: string;
    idempotencyKey?: string | null;
    summary: string;
    metadata?: Record<string, unknown> | null;
  },
  tx?: DbTransaction,
): Promise<CrmEventRecord | null> {
  const [created] = await dbOrTx(tx)
    .insert(crmEvents)
    .values({
      companyId,
      accountId: input.accountId ?? null,
      opportunityId: input.opportunityId ?? null,
      actorUserId: input.actorUserId ?? null,
      actorLabel: input.actorLabel ?? null,
      eventType: input.eventType,
      idempotencyKey: input.idempotencyKey ?? null,
      summary: input.summary,
      metadata: input.metadata ?? null,
    })
    .onConflictDoNothing()
    .returning();

  return created ?? null;
}
