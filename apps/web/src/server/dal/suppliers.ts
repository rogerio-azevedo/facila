import "server-only";

import { and, asc, count, eq, ilike, isNull, or } from "drizzle-orm";

import type { SupplierInput, SupplierListQuery } from "@/schemas/suppliers";
import { db, type DbTransaction } from "@/server/db";
import { suppliers } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type SupplierRecord = typeof suppliers.$inferSelect;

export type SupplierListItem = {
  id: string;
  name: string;
  legalName: string | null;
  personType: "individual" | "organization";
  document: string | null;
  email: string | null;
  phone: string | null;
  defaultCategoryId: string | null;
  pixKey: string | null;
  notes: string | null;
};

export type SupplierOption = {
  id: string;
  name: string;
  defaultCategoryId: string | null;
};

export type SupplierListResult = {
  items: SupplierListItem[];
  total: number;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function buildListWhere(companyId: string, query: SupplierListQuery) {
  const conditions = [eq(suppliers.companyId, companyId), isNull(suppliers.archivedAt)];

  if (query.personType) {
    conditions.push(eq(suppliers.personType, query.personType));
  }

  if (query.q) {
    const digits = query.q.replace(/\D/g, "");
    const term = `%${query.q}%`;

    if (digits) {
      conditions.push(
        or(
          ilike(suppliers.name, term),
          ilike(suppliers.legalName, term),
          ilike(suppliers.document, `%${digits}%`),
        )!,
      );
    } else {
      conditions.push(or(ilike(suppliers.name, term), ilike(suppliers.legalName, term))!);
    }
  }

  return and(...conditions);
}

export async function listSuppliers(query: SupplierListQuery): Promise<SupplierListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:read")) {
    throw new ForbiddenError();
  }

  const where = buildListWhere(ctx.companyId, query);
  const offset = (query.page - 1) * query.pageSize;

  const [countRow, rows] = await Promise.all([
    db.select({ total: count() }).from(suppliers).where(where),
    db
      .select({
        id: suppliers.id,
        name: suppliers.name,
        legalName: suppliers.legalName,
        personType: suppliers.personType,
        document: suppliers.document,
        email: suppliers.email,
        phone: suppliers.phone,
        defaultCategoryId: suppliers.defaultCategoryId,
        pixKey: suppliers.pixKey,
        notes: suppliers.notes,
      })
      .from(suppliers)
      .where(where)
      .orderBy(asc(suppliers.name))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    items: rows as SupplierListItem[],
    total: countRow[0]?.total ?? 0,
  };
}

export async function listSupplierOptions(): Promise<SupplierOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: suppliers.id,
      name: suppliers.name,
      defaultCategoryId: suppliers.defaultCategoryId,
    })
    .from(suppliers)
    .where(
      and(
        eq(suppliers.companyId, ctx.companyId),
        eq(suppliers.status, "active"),
        isNull(suppliers.archivedAt),
      ),
    )
    .orderBy(asc(suppliers.name));
}

export async function listSupplierIdsByNameSearch(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:read")) {
    throw new ForbiddenError();
  }

  const term = `%${trimmed}%`;
  const rows = await db
    .select({ id: suppliers.id })
    .from(suppliers)
    .where(
      and(
        eq(suppliers.companyId, ctx.companyId),
        isNull(suppliers.archivedAt),
        or(ilike(suppliers.name, term), ilike(suppliers.legalName, term))!,
      ),
    );

  return rows.map((row) => row.id);
}

export async function getSupplierById(supplierId: string): Promise<SupplierRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:read")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .select()
    .from(suppliers)
    .where(
      and(
        eq(suppliers.companyId, ctx.companyId),
        eq(suppliers.id, supplierId),
        isNull(suppliers.archivedAt),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function createSupplier(
  input: SupplierInput,
  tx?: DbTransaction,
): Promise<SupplierRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(suppliers)
    .values({
      companyId: ctx.companyId,
      name: input.name,
      legalName: input.legalName,
      personType: input.personType,
      document: input.document,
      email: input.email,
      phone: input.phone,
      defaultCategoryId: input.defaultCategoryId,
      pixKey: input.pixKey,
      notes: input.notes,
    })
    .returning();

  return created!;
}

export async function updateSupplier(
  supplierId: string,
  input: SupplierInput,
  tx?: DbTransaction,
): Promise<SupplierRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(suppliers)
    .set({
      name: input.name,
      legalName: input.legalName,
      personType: input.personType,
      document: input.document,
      email: input.email,
      phone: input.phone,
      defaultCategoryId: input.defaultCategoryId,
      pixKey: input.pixKey,
      notes: input.notes,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(suppliers.companyId, ctx.companyId),
        eq(suppliers.id, supplierId),
        isNull(suppliers.archivedAt),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function archiveSupplier(
  supplierId: string,
  tx?: DbTransaction,
): Promise<SupplierRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "suppliers:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(suppliers)
    .set({
      status: "archived",
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(suppliers.companyId, ctx.companyId),
        eq(suppliers.id, supplierId),
        isNull(suppliers.archivedAt),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function countSuppliersForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(suppliers)
    .where(eq(suppliers.companyId, companyId));

  return Number(row?.total ?? 0);
}

export async function deleteAllSuppliersForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(suppliers).where(eq(suppliers.companyId, companyId));
}
