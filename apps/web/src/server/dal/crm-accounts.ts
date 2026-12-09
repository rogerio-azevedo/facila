import "server-only";

import { and, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmAccounts } from "@/server/db/schema";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { ForbiddenError, requireCompanyContext, type CompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmAccountRecord = typeof crmAccounts.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function buildAccountVisibilityCondition(ctx: CompanyContext) {
  if (can(ctx, "crm:manage-team")) {
    return undefined;
  }
  return or(eq(crmAccounts.ownerUserId, ctx.userId), isNull(crmAccounts.ownerUserId));
}

export async function listCrmAccounts(filters?: {
  q?: string;
  ownerUserId?: string;
  onlyProspects?: boolean;
  onlyLinked?: boolean;
  limit?: number;
}): Promise<CrmAccountRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(crmAccounts.companyId, ctx.companyId), isNull(crmAccounts.archivedAt)];
  const visibility = buildAccountVisibilityCondition(ctx);
  if (visibility) conditions.push(visibility);

  if (filters?.ownerUserId === "unassigned") {
    conditions.push(isNull(crmAccounts.ownerUserId));
  } else if (filters?.ownerUserId) {
    conditions.push(eq(crmAccounts.ownerUserId, filters.ownerUserId));
  }

  if (filters?.onlyProspects) {
    conditions.push(isNull(crmAccounts.clientId));
  }

  if (filters?.q?.trim()) {
    const q = filters.q.trim();
    const digits = q.replace(/\D/g, "");
    if (digits.length >= 3) {
      conditions.push(
        or(
          ilike(crmAccounts.name, `%${q}%`),
          ilike(crmAccounts.tradeName, `%${q}%`),
          ilike(crmAccounts.normalizedDocument, `%${digits}%`),
        )!,
      );
    } else {
      conditions.push(
        or(ilike(crmAccounts.name, `%${q}%`), ilike(crmAccounts.tradeName, `%${q}%`))!,
      );
    }
  }

  return db
    .select()
    .from(crmAccounts)
    .where(and(...conditions))
    .orderBy(desc(crmAccounts.updatedAt))
    .limit(filters?.limit ?? 200);
}

export async function listCrmAccountsByIds(accountIds: string[]): Promise<CrmAccountRecord[]> {
  if (accountIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmAccounts)
    .where(
      and(
        eq(crmAccounts.companyId, ctx.companyId),
        inArray(crmAccounts.id, accountIds),
        isNull(crmAccounts.archivedAt),
      ),
    );
}

export async function getCrmAccountById(
  accountId: string,
  tx?: DbTransaction,
): Promise<CrmAccountRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const row = await dbOrTx(tx).query.crmAccounts.findFirst({
    where: and(
      eq(crmAccounts.id, accountId),
      eq(crmAccounts.companyId, ctx.companyId),
      isNull(crmAccounts.archivedAt),
    ),
  });

  if (!row) return null;
  if (!canActorAccessCrmOwner(ctx, row.ownerUserId)) {
    throw new ForbiddenError();
  }
  return row;
}

export async function getCrmAccountByIdInternal(
  companyId: string,
  accountId: string,
  tx?: DbTransaction,
): Promise<CrmAccountRecord | null> {
  const row = await dbOrTx(tx).query.crmAccounts.findFirst({
    where: and(
      eq(crmAccounts.id, accountId),
      eq(crmAccounts.companyId, companyId),
      isNull(crmAccounts.archivedAt),
    ),
  });
  return row ?? null;
}

export async function findCrmAccountByClientIdInternal(
  companyId: string,
  clientId: string,
  tx?: DbTransaction,
): Promise<CrmAccountRecord | null> {
  const row = await dbOrTx(tx).query.crmAccounts.findFirst({
    where: and(
      eq(crmAccounts.companyId, companyId),
      eq(crmAccounts.clientId, clientId),
      isNull(crmAccounts.archivedAt),
    ),
  });
  return row ?? null;
}

export async function findCrmAccountByDocumentInternal(
  companyId: string,
  normalizedDocument: string,
  tx?: DbTransaction,
): Promise<CrmAccountRecord | null> {
  const row = await dbOrTx(tx).query.crmAccounts.findFirst({
    where: and(
      eq(crmAccounts.companyId, companyId),
      eq(crmAccounts.normalizedDocument, normalizedDocument),
      isNull(crmAccounts.archivedAt),
    ),
  });
  return row ?? null;
}

export async function createCrmAccountInternal(
  companyId: string,
  input: {
    ownerUserId?: string | null;
    clientId?: string | null;
    name: string;
    tradeName?: string | null;
    personType?: "individual" | "organization" | null;
    normalizedDocument?: string | null;
    origin?: string;
    segment?: string | null;
    phone?: string | null;
    email?: string | null;
    website?: string | null;
    notes?: string | null;
  },
  tx?: DbTransaction,
): Promise<CrmAccountRecord> {
  const [created] = await dbOrTx(tx)
    .insert(crmAccounts)
    .values({
      companyId,
      ownerUserId: input.ownerUserId ?? null,
      clientId: input.clientId ?? null,
      name: input.name,
      tradeName: input.tradeName ?? null,
      personType: input.personType ?? null,
      normalizedDocument: input.normalizedDocument ?? null,
      origin: input.origin ?? "manual",
      segment: input.segment ?? null,
      phone: input.phone ?? null,
      email: input.email || null,
      website: input.website ?? null,
      notes: input.notes ?? null,
    })
    .returning();
  return created;
}

export async function updateCrmAccountInternal(
  companyId: string,
  accountId: string,
  patch: Partial<{
    ownerUserId: string | null;
    clientId: string | null;
    name: string;
    tradeName: string | null;
    personType: "individual" | "organization" | null;
    normalizedDocument: string | null;
    origin: string;
    segment: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    notes: string | null;
    archivedAt: Date | null;
  }>,
  tx?: DbTransaction,
): Promise<CrmAccountRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(crmAccounts)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(crmAccounts.id, accountId), eq(crmAccounts.companyId, companyId)))
    .returning();
  return updated ?? null;
}
