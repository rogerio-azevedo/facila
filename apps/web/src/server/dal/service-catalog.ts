import "server-only";

import { and, asc, count, eq, ilike, isNull, or } from "drizzle-orm";

import type { ServiceCatalogInput, ServiceCatalogListQuery } from "@/schemas/service-catalog";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { serviceCatalog } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceCatalogRecord = typeof serviceCatalog.$inferSelect;

export type ServiceCatalogListItem = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  unit: "HR" | "UN" | "VISITA" | "PONTO";
  unitPrice: string;
  estimatedCost: string | null;
  estimatedDurationMinutes: number;
  issuerServiceProfileId: string | null;
  defaultCategoryId: string | null;
  status: "active" | "inactive";
  createdAt: Date;
};

export async function listServiceCatalog(
  query: ServiceCatalogListQuery = { q: "", status: "all" },
  tx?: DbTransaction,
): Promise<{ items: ServiceCatalogListItem[]; total: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-catalog:read")) {
    throw new ForbiddenError();
  }

  const showCost = ctx.role !== "technician";
  const conditions = [
    eq(serviceCatalog.companyId, ctx.companyId),
    isNull(serviceCatalog.archivedAt),
  ];

  if (query.status !== "all") {
    conditions.push(eq(serviceCatalog.status, query.status));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(serviceCatalog.name, pattern),
        ilike(serviceCatalog.code, pattern),
        ilike(serviceCatalog.description, pattern),
      )!,
    );
  }

  const where = and(...conditions);

  const [rows, totalRows] = await Promise.all([
    dbOrTx(tx)
      .select({
        id: serviceCatalog.id,
        code: serviceCatalog.code,
        name: serviceCatalog.name,
        description: serviceCatalog.description,
        unit: serviceCatalog.unit,
        unitPrice: serviceCatalog.unitPrice,
        estimatedCost: serviceCatalog.estimatedCost,
        estimatedDurationMinutes: serviceCatalog.estimatedDurationMinutes,
        issuerServiceProfileId: serviceCatalog.issuerServiceProfileId,
        defaultCategoryId: serviceCatalog.defaultCategoryId,
        status: serviceCatalog.status,
        createdAt: serviceCatalog.createdAt,
      })
      .from(serviceCatalog)
      .where(where)
      .orderBy(asc(serviceCatalog.name)),
    dbOrTx(tx).select({ total: count() }).from(serviceCatalog).where(where),
  ]);

  return {
    items: rows.map((row) => ({
      ...row,
      estimatedCost: showCost ? row.estimatedCost : null,
    })),
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function createServiceCatalogItem(
  input: ServiceCatalogInput,
  tx?: DbTransaction,
): Promise<ServiceCatalogRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-catalog:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(serviceCatalog)
    .values({
      companyId: ctx.companyId,
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      unit: input.unit,
      unitPrice: input.unitPrice.toFixed(2),
      estimatedCost: input.estimatedCost.toFixed(2),
      estimatedDurationMinutes: input.estimatedDurationMinutes,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      defaultCategoryId: input.defaultCategoryId ?? null,
      status: input.status,
    })
    .returning();

  return created!;
}

export async function updateServiceCatalogItem(
  id: string,
  input: ServiceCatalogInput,
  tx?: DbTransaction,
): Promise<ServiceCatalogRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-catalog:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(serviceCatalog)
    .set({
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      unit: input.unit,
      unitPrice: input.unitPrice.toFixed(2),
      estimatedCost: input.estimatedCost.toFixed(2),
      estimatedDurationMinutes: input.estimatedDurationMinutes,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      defaultCategoryId: input.defaultCategoryId ?? null,
      status: input.status,
      updatedAt: new Date(),
    })
    .where(and(eq(serviceCatalog.id, id), eq(serviceCatalog.companyId, ctx.companyId)))
    .returning();

  return updated;
}

export async function archiveServiceCatalogItem(
  id: string,
  tx?: DbTransaction,
): Promise<ServiceCatalogRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-catalog:manage")) {
    throw new ForbiddenError();
  }

  const [archived] = await dbOrTx(tx)
    .update(serviceCatalog)
    .set({
      status: "inactive",
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(serviceCatalog.id, id), eq(serviceCatalog.companyId, ctx.companyId)))
    .returning();

  return archived;
}

export async function listActiveServicesPublicForCompanyInternal(
  companyId: string,
  tx?: DbTransaction,
) {
  return dbOrTx(tx)
    .select({
      id: serviceCatalog.id,
      code: serviceCatalog.code,
      name: serviceCatalog.name,
      unit: serviceCatalog.unit,
      unitPrice: serviceCatalog.unitPrice,
    })
    .from(serviceCatalog)
    .where(
      and(
        eq(serviceCatalog.companyId, companyId),
        eq(serviceCatalog.status, "active"),
        isNull(serviceCatalog.archivedAt),
      ),
    )
    .orderBy(asc(serviceCatalog.name));
}

export async function getServiceCatalogByIdForCompanyInternal(
  serviceId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceCatalogRecord | undefined> {
  return dbOrTx(tx).query.serviceCatalog.findFirst({
    where: and(
      eq(serviceCatalog.id, serviceId),
      eq(serviceCatalog.companyId, companyId),
      isNull(serviceCatalog.archivedAt),
    ),
  });
}
