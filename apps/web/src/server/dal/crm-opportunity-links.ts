import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmOpportunityLinks } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmOpportunityLinkRecord = typeof crmOpportunityLinks.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmOpportunityLinksByOpportunityId(
  opportunityId: string,
): Promise<CrmOpportunityLinkRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmOpportunityLinks)
    .where(
      and(
        eq(crmOpportunityLinks.companyId, ctx.companyId),
        eq(crmOpportunityLinks.opportunityId, opportunityId),
      ),
    )
    .orderBy(desc(crmOpportunityLinks.createdAt));
}

export async function listCrmOpportunityLinksByOpportunityIds(
  opportunityIds: string[],
): Promise<CrmOpportunityLinkRecord[]> {
  if (opportunityIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmOpportunityLinks)
    .where(
      and(
        eq(crmOpportunityLinks.companyId, ctx.companyId),
        inArray(crmOpportunityLinks.opportunityId, opportunityIds),
      ),
    )
    .orderBy(desc(crmOpportunityLinks.createdAt));
}

export async function listCrmOpportunityLinksByOpportunityIdInternal(
  companyId: string,
  opportunityId: string,
  tx?: DbTransaction,
): Promise<CrmOpportunityLinkRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(crmOpportunityLinks)
    .where(
      and(
        eq(crmOpportunityLinks.companyId, companyId),
        eq(crmOpportunityLinks.opportunityId, opportunityId),
      ),
    )
    .orderBy(desc(crmOpportunityLinks.createdAt));
}

export async function createCrmOpportunityLinkInternal(
  companyId: string,
  input: {
    opportunityId: string;
    targetType: "sales_order" | "contract" | "service_order" | "account_receivable";
    targetId: string;
    proposalId?: string | null;
    createdByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<CrmOpportunityLinkRecord | null> {
  const [created] = await dbOrTx(tx)
    .insert(crmOpportunityLinks)
    .values({
      companyId,
      opportunityId: input.opportunityId,
      targetType: input.targetType,
      targetId: input.targetId,
      proposalId: input.proposalId ?? null,
      createdByUserId: input.createdByUserId ?? null,
    })
    .onConflictDoNothing()
    .returning();
  return created ?? null;
}
