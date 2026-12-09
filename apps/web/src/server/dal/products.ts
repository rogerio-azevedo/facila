import "server-only";

import { and, asc, count, eq, ilike, isNull, or } from "drizzle-orm";

import type { ProductInput, ProductListQuery } from "@/schemas/products";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { products } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ProductRecord = typeof products.$inferSelect;

export type ProductListItem = {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  brand: string | null;
  modelName: string | null;
  gtin: string | null;
  unit: string;
  unitPrice: string;
  costPrice: string | null;
  tracksSerialNumber: boolean;
  warrantyMonths: number;
  minStockQty: string;
  ncm: string | null;
  cest: string | null;
  origin: number;
  cfopInternal: string | null;
  cfopInterstate: string | null;
  csosn: string | null;
  icmsCst: string | null;
  defaultCategoryId: string | null;
  status: "active" | "inactive";
  createdAt: Date;
};

export type ProductOption = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  unitPrice: string;
  costPrice: string | null;
  tracksSerialNumber: boolean;
  warrantyMonths: number;
  ncm: string | null;
  cest: string | null;
  cfopInternal: string | null;
};

function toDecimalString(value: number | null | undefined, scale = 4): string | null {
  if (value === null || value === undefined) return null;
  return value.toFixed(scale);
}

export async function listProducts(
  query: ProductListQuery = { q: "", status: "all", tracksSerial: "all" },
  tx?: DbTransaction,
): Promise<{ items: ProductListItem[]; total: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:read")) {
    throw new ForbiddenError();
  }

  const showCost = ctx.role !== "technician";
  const conditions = [eq(products.companyId, ctx.companyId), isNull(products.archivedAt)];

  if (query.status !== "all") {
    conditions.push(eq(products.status, query.status));
  }
  if (query.tracksSerial === "yes") {
    conditions.push(eq(products.tracksSerialNumber, true));
  } else if (query.tracksSerial === "no") {
    conditions.push(eq(products.tracksSerialNumber, false));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(products.name, pattern),
        ilike(products.sku, pattern),
        ilike(products.brand, pattern),
        ilike(products.modelName, pattern),
        ilike(products.ncm, pattern),
      )!,
    );
  }

  const where = and(...conditions);

  const [rows, totalRows] = await Promise.all([
    dbOrTx(tx)
      .select({
        id: products.id,
        sku: products.sku,
        name: products.name,
        description: products.description,
        brand: products.brand,
        modelName: products.modelName,
        gtin: products.gtin,
        unit: products.unit,
        unitPrice: products.unitPrice,
        costPrice: products.costPrice,
        tracksSerialNumber: products.tracksSerialNumber,
        warrantyMonths: products.warrantyMonths,
        minStockQty: products.minStockQty,
        ncm: products.ncm,
        cest: products.cest,
        origin: products.origin,
        cfopInternal: products.cfopInternal,
        cfopInterstate: products.cfopInterstate,
        csosn: products.csosn,
        icmsCst: products.icmsCst,
        defaultCategoryId: products.defaultCategoryId,
        status: products.status,
        createdAt: products.createdAt,
      })
      .from(products)
      .where(where)
      .orderBy(asc(products.name)),
    dbOrTx(tx).select({ total: count() }).from(products).where(where),
  ]);

  return {
    items: rows.map((row) => ({
      ...row,
      costPrice: showCost ? row.costPrice : null,
    })),
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function listProductOptions(tx?: DbTransaction): Promise<ProductOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:read")) {
    throw new ForbiddenError();
  }

  const showCost = ctx.role !== "technician";
  const rows = await dbOrTx(tx)
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
      unitPrice: products.unitPrice,
      costPrice: products.costPrice,
      tracksSerialNumber: products.tracksSerialNumber,
      warrantyMonths: products.warrantyMonths,
      ncm: products.ncm,
      cest: products.cest,
      cfopInternal: products.cfopInternal,
    })
    .from(products)
    .where(
      and(
        eq(products.companyId, ctx.companyId),
        eq(products.status, "active"),
        isNull(products.archivedAt),
      ),
    )
    .orderBy(asc(products.name));

  return rows.map((row) => ({
    ...row,
    costPrice: showCost ? row.costPrice : null,
  }));
}

export async function getProductById(
  id: string,
  tx?: DbTransaction,
): Promise<ProductRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.products.findFirst({
    where: and(
      eq(products.id, id),
      eq(products.companyId, ctx.companyId),
      isNull(products.archivedAt),
    ),
  });
}

export async function createProduct(
  input: ProductInput,
  tx?: DbTransaction,
): Promise<ProductRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(products)
    .values({
      companyId: ctx.companyId,
      sku: input.sku,
      name: input.name,
      description: input.description ?? null,
      brand: input.brand ?? null,
      modelName: input.modelName ?? null,
      gtin: input.gtin ?? null,
      unit: input.unit.toUpperCase(),
      unitPrice: input.unitPrice.toFixed(4),
      costPrice: input.costPrice.toFixed(4),
      netWeightKg: toDecimalString(input.netWeightKg, 3),
      grossWeightKg: toDecimalString(input.grossWeightKg, 3),
      tracksSerialNumber: input.tracksSerialNumber,
      warrantyMonths: input.warrantyMonths,
      minStockQty: input.minStockQty.toFixed(4),
      ncm: input.ncm ?? null,
      cest: input.cest ?? null,
      origin: input.origin,
      cfopInternal: input.cfopInternal ?? null,
      cfopInterstate: input.cfopInterstate ?? null,
      csosn: input.csosn ?? null,
      icmsCst: input.icmsCst ?? null,
      icmsRate: toDecimalString(input.icmsRate, 4),
      icmsReductionPercent: toDecimalString(input.icmsReductionPercent, 4),
      ipiCst: input.ipiCst ?? null,
      ipiRate: toDecimalString(input.ipiRate, 4),
      ipiCenq: input.ipiCenq ?? null,
      pisCst: input.pisCst ?? null,
      cofinsCst: input.cofinsCst ?? null,
      ibsCbsCst: input.ibsCbsCst ?? null,
      cClassTrib: input.cClassTrib ?? null,
      defaultCategoryId: input.defaultCategoryId ?? null,
      status: input.status,
    })
    .returning();

  return created!;
}

export async function updateProduct(
  id: string,
  input: ProductInput,
  tx?: DbTransaction,
): Promise<ProductRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(products)
    .set({
      sku: input.sku,
      name: input.name,
      description: input.description ?? null,
      brand: input.brand ?? null,
      modelName: input.modelName ?? null,
      gtin: input.gtin ?? null,
      unit: input.unit.toUpperCase(),
      unitPrice: input.unitPrice.toFixed(4),
      costPrice: input.costPrice.toFixed(4),
      netWeightKg: toDecimalString(input.netWeightKg, 3),
      grossWeightKg: toDecimalString(input.grossWeightKg, 3),
      tracksSerialNumber: input.tracksSerialNumber,
      warrantyMonths: input.warrantyMonths,
      minStockQty: input.minStockQty.toFixed(4),
      ncm: input.ncm ?? null,
      cest: input.cest ?? null,
      origin: input.origin,
      cfopInternal: input.cfopInternal ?? null,
      cfopInterstate: input.cfopInterstate ?? null,
      csosn: input.csosn ?? null,
      icmsCst: input.icmsCst ?? null,
      icmsRate: toDecimalString(input.icmsRate, 4),
      icmsReductionPercent: toDecimalString(input.icmsReductionPercent, 4),
      ipiCst: input.ipiCst ?? null,
      ipiRate: toDecimalString(input.ipiRate, 4),
      ipiCenq: input.ipiCenq ?? null,
      pisCst: input.pisCst ?? null,
      cofinsCst: input.cofinsCst ?? null,
      ibsCbsCst: input.ibsCbsCst ?? null,
      cClassTrib: input.cClassTrib ?? null,
      defaultCategoryId: input.defaultCategoryId ?? null,
      status: input.status,
      updatedAt: new Date(),
    })
    .where(and(eq(products.id, id), eq(products.companyId, ctx.companyId)))
    .returning();

  return updated;
}

export async function archiveProduct(
  id: string,
  tx?: DbTransaction,
): Promise<ProductRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:manage")) {
    throw new ForbiddenError();
  }

  const [archived] = await dbOrTx(tx)
    .update(products)
    .set({
      status: "inactive",
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(products.id, id), eq(products.companyId, ctx.companyId)))
    .returning();

  return archived;
}

export async function listActiveProductsPublicForCompanyInternal(
  companyId: string,
  tx?: DbTransaction,
) {
  return dbOrTx(tx)
    .select({
      id: products.id,
      sku: products.sku,
      name: products.name,
      unit: products.unit,
      unitPrice: products.unitPrice,
      tracksSerialNumber: products.tracksSerialNumber,
    })
    .from(products)
    .where(
      and(
        eq(products.companyId, companyId),
        eq(products.status, "active"),
        isNull(products.archivedAt),
      ),
    )
    .orderBy(asc(products.name));
}

export async function getProductByIdForCompanyInternal(
  productId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ProductRecord | undefined> {
  return dbOrTx(tx).query.products.findFirst({
    where: and(
      eq(products.id, productId),
      eq(products.companyId, companyId),
      isNull(products.archivedAt),
    ),
  });
}
