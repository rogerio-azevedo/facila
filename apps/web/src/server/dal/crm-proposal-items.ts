import "server-only";

import { and, asc, eq, inArray } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmProposalItems } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmProposalItemRecord = typeof crmProposalItems.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmProposalItemsInternal(
  companyId: string,
  proposalId: string,
  tx?: DbTransaction,
): Promise<CrmProposalItemRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(crmProposalItems)
    .where(
      and(eq(crmProposalItems.companyId, companyId), eq(crmProposalItems.proposalId, proposalId)),
    )
    .orderBy(asc(crmProposalItems.lineNumber));
}

export async function listCrmProposalItemsByProposalIds(
  proposalIds: string[],
): Promise<CrmProposalItemRecord[]> {
  if (proposalIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmProposalItems)
    .where(
      and(
        eq(crmProposalItems.companyId, ctx.companyId),
        inArray(crmProposalItems.proposalId, proposalIds),
      ),
    )
    .orderBy(asc(crmProposalItems.lineNumber));
}

export async function deleteCrmProposalItemsByProposalIdInternal(
  companyId: string,
  proposalId: string,
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .delete(crmProposalItems)
    .where(
      and(eq(crmProposalItems.companyId, companyId), eq(crmProposalItems.proposalId, proposalId)),
    );
}

export async function createCrmProposalItemsBatchInternal(
  companyId: string,
  items: Array<{
    proposalId: string;
    lineNumber: number;
    itemKind: "product" | "service" | "custom";
    billingKind: "one_time" | "recurring";
    productId?: string | null;
    serviceCatalogId?: string | null;
    sectionName?: string | null;
    skuOrCode?: string | null;
    description: string;
    detailedDescription?: string | null;
    unit: string;
    quantity: string;
    unitPrice: string;
    unitCostSnapshot?: string | null;
    discount: string;
    totalPrice: string;
    billingCycle?: string | null;
  }>,
  tx?: DbTransaction,
): Promise<CrmProposalItemRecord[]> {
  if (items.length === 0) return [];
  return dbOrTx(tx)
    .insert(crmProposalItems)
    .values(items.map((item) => ({ ...item, companyId })))
    .returning();
}
