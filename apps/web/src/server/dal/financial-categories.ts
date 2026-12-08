import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import type {
  FinancialCategoryDreGroup,
  FinancialCategoryInput,
  FinancialCategorySystemRole,
  FinancialCategoryType,
} from "@/schemas/financial-categories";
import { db, type DbTransaction } from "@/server/db";
import { financialCategories } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type FinancialCategoryRecord = typeof financialCategories.$inferSelect;

export type FinancialCategoryOption = {
  id: string;
  code: string | null;
  name: string;
  type: FinancialCategoryType;
  dreGroup: FinancialCategoryDreGroup;
  systemRole: FinancialCategorySystemRole | null;
  parentId: string | null;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listFinancialCategories(): Promise<FinancialCategoryRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:read")) {
    throw new ForbiddenError();
  }

  return db
    .select()
    .from(financialCategories)
    .where(
      and(
        eq(financialCategories.companyId, ctx.companyId),
        isNull(financialCategories.archivedAt),
      ),
    )
    .orderBy(
      asc(financialCategories.code),
      asc(financialCategories.type),
      asc(financialCategories.name),
    );
}

export async function listFinancialCategoryOptions(
  type?: FinancialCategoryType,
): Promise<FinancialCategoryOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(financialCategories.companyId, ctx.companyId),
    eq(financialCategories.status, "active"),
    isNull(financialCategories.archivedAt),
  ];

  if (type) {
    conditions.push(eq(financialCategories.type, type));
  }

  const rows = await db
    .select({
      id: financialCategories.id,
      code: financialCategories.code,
      name: financialCategories.name,
      type: financialCategories.type,
      dreGroup: financialCategories.dreGroup,
      systemRole: financialCategories.systemRole,
      parentId: financialCategories.parentId,
    })
    .from(financialCategories)
    .where(and(...conditions))
    .orderBy(asc(financialCategories.code), asc(financialCategories.name));

  return rows as FinancialCategoryOption[];
}

export async function getFinancialCategoryById(
  categoryId: string,
  tx?: DbTransaction,
): Promise<FinancialCategoryRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:read")) {
    throw new ForbiddenError();
  }

  const [row] = await dbOrTx(tx)
    .select()
    .from(financialCategories)
    .where(
      and(
        eq(financialCategories.companyId, ctx.companyId),
        eq(financialCategories.id, categoryId),
        isNull(financialCategories.archivedAt),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function createFinancialCategory(
  input: FinancialCategoryInput,
  tx?: DbTransaction,
): Promise<FinancialCategoryRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  if (input.parentId) {
    const [parent] = await database
      .select({ id: financialCategories.id })
      .from(financialCategories)
      .where(
        and(
          eq(financialCategories.companyId, ctx.companyId),
          eq(financialCategories.id, input.parentId),
          isNull(financialCategories.archivedAt),
        ),
      )
      .limit(1);

    if (!parent) {
      throw new Error("parent-category-not-found");
    }
  }

  const [created] = await database
    .insert(financialCategories)
    .values({
      companyId: ctx.companyId,
      parentId: input.parentId,
      code: input.code,
      name: input.name,
      type: input.type,
      dreGroup: input.dreGroup,
      createdByUserId: ctx.userId,
    })
    .returning();

  return created!;
}

export async function updateFinancialCategory(
  categoryId: string,
  input: FinancialCategoryInput,
  tx?: DbTransaction,
): Promise<FinancialCategoryRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:manage")) {
    throw new ForbiddenError();
  }

  if (input.parentId === categoryId) {
    throw new Error("parent-category-self");
  }

  const database = dbOrTx(tx);

  if (input.parentId) {
    const [parent] = await database
      .select({ id: financialCategories.id })
      .from(financialCategories)
      .where(
        and(
          eq(financialCategories.companyId, ctx.companyId),
          eq(financialCategories.id, input.parentId),
          isNull(financialCategories.archivedAt),
        ),
      )
      .limit(1);

    if (!parent) {
      throw new Error("parent-category-not-found");
    }
  }

  const [updated] = await database
    .update(financialCategories)
    .set({
      parentId: input.parentId,
      code: input.code,
      name: input.name,
      type: input.type,
      dreGroup: input.dreGroup,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(financialCategories.companyId, ctx.companyId),
        eq(financialCategories.id, categoryId),
        isNull(financialCategories.archivedAt),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function archiveFinancialCategory(
  categoryId: string,
  tx?: DbTransaction,
): Promise<FinancialCategoryRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);
  const [existing] = await database
    .select({ id: financialCategories.id, systemRole: financialCategories.systemRole })
    .from(financialCategories)
    .where(
      and(
        eq(financialCategories.companyId, ctx.companyId),
        eq(financialCategories.id, categoryId),
        isNull(financialCategories.archivedAt),
      ),
    )
    .limit(1);

  if (!existing) {
    return null;
  }

  if (existing.systemRole) {
    throw new Error("system-category-cannot-archive");
  }

  const [updated] = await database
    .update(financialCategories)
    .set({
      status: "archived",
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(financialCategories.companyId, ctx.companyId),
        eq(financialCategories.id, categoryId),
      ),
    )
    .returning();

  return updated ?? null;
}

export type SeedFinancialCategoryRow = {
  code: string;
  name: string;
  type: FinancialCategoryType;
  dreGroup: FinancialCategoryDreGroup;
  systemRole: FinancialCategorySystemRole | null;
};

export async function listActiveCategoriesForCompanyInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<Pick<FinancialCategoryRecord, "id" | "code" | "name" | "systemRole">[]> {
  return dbOrTx(tx)
    .select({
      id: financialCategories.id,
      code: financialCategories.code,
      name: financialCategories.name,
      systemRole: financialCategories.systemRole,
    })
    .from(financialCategories)
    .where(
      and(
        eq(financialCategories.companyId, companyId),
        isNull(financialCategories.archivedAt),
      ),
    );
}

export async function insertFinancialCategoriesForCompanyInternal(
  companyId: string,
  rows: SeedFinancialCategoryRow[],
  tx?: DbTransaction,
): Promise<FinancialCategoryRecord[]> {
  if (rows.length === 0) {
    return [];
  }

  return dbOrTx(tx)
    .insert(financialCategories)
    .values(
      rows.map((row) => ({
        companyId,
        code: row.code,
        name: row.name,
        type: row.type,
        dreGroup: row.dreGroup,
        systemRole: row.systemRole,
      })),
    )
    .returning();
}
