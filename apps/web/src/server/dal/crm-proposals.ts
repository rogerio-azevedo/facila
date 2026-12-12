import "server-only";

import { and, desc, eq, ilike, inArray, max, ne, or, sql } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmProposals } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmProposalRecord = typeof crmProposals.$inferSelect;
export type CrmProposalStatus = CrmProposalRecord["status"];

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmProposalsForCompany(filters?: {
  opportunityIds?: string[];
  status?: CrmProposalStatus | "all";
  q?: string;
  includeSuperseded?: boolean;
  limit?: number;
}): Promise<CrmProposalRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  if (filters?.opportunityIds && filters.opportunityIds.length === 0) {
    return [];
  }

  const conditions = [eq(crmProposals.companyId, ctx.companyId)];

  if (filters?.opportunityIds) {
    conditions.push(inArray(crmProposals.opportunityId, filters.opportunityIds));
  }

  if (filters?.status && filters.status !== "all") {
    conditions.push(eq(crmProposals.status, filters.status));
  } else if (!filters?.includeSuperseded) {
    conditions.push(ne(crmProposals.status, "superseded"));
  }

  if (filters?.q?.trim()) {
    const pattern = `%${filters.q.trim()}%`;
    conditions.push(or(ilike(crmProposals.code, pattern), ilike(crmProposals.title, pattern))!);
  }

  return db
    .select()
    .from(crmProposals)
    .where(and(...conditions))
    .orderBy(desc(crmProposals.updatedAt), desc(crmProposals.createdAt))
    .limit(filters?.limit ?? 300);
}

export async function getCrmProposalById(proposalId: string): Promise<CrmProposalRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  const row = await db.query.crmProposals.findFirst({
    where: and(eq(crmProposals.id, proposalId), eq(crmProposals.companyId, ctx.companyId)),
  });
  return row ?? null;
}

export async function listCrmProposalsByOpportunityId(
  opportunityId: string,
): Promise<CrmProposalRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmProposals)
    .where(
      and(eq(crmProposals.companyId, ctx.companyId), eq(crmProposals.opportunityId, opportunityId)),
    )
    .orderBy(desc(crmProposals.versionNumber), desc(crmProposals.createdAt));
}

export async function listLatestCrmProposalsByOpportunityIds(
  opportunityIds: string[],
): Promise<CrmProposalRecord[]> {
  if (opportunityIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmProposals)
    .where(
      and(
        eq(crmProposals.companyId, ctx.companyId),
        inArray(crmProposals.opportunityId, opportunityIds),
      ),
    )
    .orderBy(desc(crmProposals.versionNumber), desc(crmProposals.createdAt));
}

export async function getCrmProposalByIdInternal(
  companyId: string,
  proposalId: string,
  tx?: DbTransaction,
): Promise<CrmProposalRecord | null> {
  const row = await dbOrTx(tx).query.crmProposals.findFirst({
    where: and(eq(crmProposals.id, proposalId), eq(crmProposals.companyId, companyId)),
  });
  return row ?? null;
}

export async function getCrmProposalByPublicTokenInternal(
  token: string,
  tx?: DbTransaction,
): Promise<CrmProposalRecord | null> {
  const row = await dbOrTx(tx).query.crmProposals.findFirst({
    where: eq(crmProposals.publicToken, token),
  });
  return row ?? null;
}

export async function allocateNextProposalNumberInternal(
  companyId: string,
  opportunityId: string,
  tx?: DbTransaction,
): Promise<{ proposalNumber: number; versionNumber: number }> {
  const database = dbOrTx(tx);
  const existingForOpp = await database
    .select({
      proposalNumber: crmProposals.proposalNumber,
      maxVersion: max(crmProposals.versionNumber),
    })
    .from(crmProposals)
    .where(and(eq(crmProposals.companyId, companyId), eq(crmProposals.opportunityId, opportunityId)))
    .groupBy(crmProposals.proposalNumber)
    .limit(1);

  if (existingForOpp[0]) {
    return {
      proposalNumber: existingForOpp[0].proposalNumber,
      versionNumber: (existingForOpp[0].maxVersion ?? 0) + 1,
    };
  }

  const [maxRow] = await database
    .select({ maxNum: max(crmProposals.proposalNumber) })
    .from(crmProposals)
    .where(eq(crmProposals.companyId, companyId));

  return {
    proposalNumber: (maxRow?.maxNum ?? 0) + 1,
    versionNumber: 1,
  };
}

export async function supersedePreviousProposalsInternal(
  companyId: string,
  opportunityId: string,
  exceptProposalId: string,
  tx?: DbTransaction,
  statusesToSupersede: CrmProposalStatus[] = ["draft", "sent", "viewed"],
): Promise<void> {
  if (statusesToSupersede.length === 0) return;
  await dbOrTx(tx)
    .update(crmProposals)
    .set({ status: "superseded", updatedAt: new Date() })
    .where(
      and(
        eq(crmProposals.companyId, companyId),
        eq(crmProposals.opportunityId, opportunityId),
        ne(crmProposals.id, exceptProposalId),
        inArray(crmProposals.status, statusesToSupersede),
      ),
    );
}

export async function createCrmProposalInternal(
  companyId: string,
  input: {
    opportunityId: string;
    parentProposalId?: string | null;
    proposalNumber: number;
    versionNumber: number;
    code: string;
    title: string;
    status: "draft" | "sent";
    publicToken: string;
    validUntil?: Date | null;
    oneTimeSubtotal: string;
    mrrSubtotal: string;
    freightAmount?: string;
    discountAmount: string;
    mrrDiscountAmount?: string;
    totalOneTimeAmount: string;
    totalMrrAmount: string;
    paymentMethod: string;
    installmentsCount: number;
    paymentTerms?: string | null;
    scopeSummary?: string | null;
    deliveryTerms?: string | null;
    warrantyTerms?: string | null;
    notes?: string | null;
    internalNotes?: string | null;
    sentAt?: Date | null;
    createdByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<CrmProposalRecord> {
  const [created] = await dbOrTx(tx)
    .insert(crmProposals)
    .values({
      companyId,
      ...input,
    })
    .returning();
  return created;
}

export async function updateCrmProposalInternal(
  companyId: string,
  proposalId: string,
  patch: Partial<{
    title: string;
    validUntil: Date | null;
    oneTimeSubtotal: string;
    mrrSubtotal: string;
    freightAmount: string;
    discountAmount: string;
    mrrDiscountAmount: string;
    totalOneTimeAmount: string;
    totalMrrAmount: string;
    paymentMethod: string;
    installmentsCount: number;
    paymentTerms: string | null;
    scopeSummary: string | null;
    deliveryTerms: string | null;
    warrantyTerms: string | null;
    notes: string | null;
    internalNotes: string | null;
    status: CrmProposalStatus;
    sentAt: Date | null;
    acceptedAt: Date | null;
    acceptedByName: string | null;
    acceptedByDocument: string | null;
    acceptedByIp: string | null;
    rejectedAt: Date | null;
    rejectionReason: string | null;
  }>,
  tx?: DbTransaction,
): Promise<CrmProposalRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(crmProposals)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(crmProposals.id, proposalId), eq(crmProposals.companyId, companyId)))
    .returning();
  return updated ?? null;
}

export async function recordCrmProposalViewInternal(
  proposalId: string,
  now = new Date(),
  tx?: DbTransaction,
): Promise<CrmProposalRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(crmProposals)
    .set({
      viewCount: sql`${crmProposals.viewCount} + 1`,
      firstViewedAt: sql`COALESCE(${crmProposals.firstViewedAt}, ${now})`,
      lastViewedAt: now,
      status: sql`CASE WHEN ${crmProposals.status} IN ('draft', 'sent') THEN 'viewed'::crm_proposal_status ELSE ${crmProposals.status} END`,
      updatedAt: now,
    })
    .where(eq(crmProposals.id, proposalId))
    .returning();
  return updated ?? null;
}
