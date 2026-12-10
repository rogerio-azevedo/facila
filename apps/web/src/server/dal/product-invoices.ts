import "server-only";

import { and, asc, count, desc, eq, ilike, inArray, isNull, lte, or } from "drizzle-orm";

import type { ProductInvoiceListQuery } from "@/schemas/product-invoices";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { productInvoices } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ProductInvoiceRecord = typeof productInvoices.$inferSelect;

export type ProductInvoiceStatusSummary = {
  id: string;
  number: number;
  series: number;
  status: ProductInvoiceRecord["status"];
  xMotivo: string | null;
};

export async function listProductInvoiceSummariesByIds(
  ids: string[],
  tx?: DbTransaction,
): Promise<ProductInvoiceStatusSummary[]> {
  if (ids.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:read") && !can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select({
      id: productInvoices.id,
      number: productInvoices.number,
      series: productInvoices.series,
      status: productInvoices.status,
      xMotivo: productInvoices.xMotivo,
    })
    .from(productInvoices)
    .where(
      and(
        eq(productInvoices.companyId, ctx.companyId),
        inArray(productInvoices.id, ids),
        isNull(productInvoices.archivedAt),
      ),
    );
}

export async function listProductInvoices(
  query: ProductInvoiceListQuery = { q: "", status: "all", environment: "all" },
  tx?: DbTransaction,
): Promise<{ items: ProductInvoiceRecord[]; total: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(productInvoices.companyId, ctx.companyId),
    isNull(productInvoices.archivedAt),
  ];

  if (query.status !== "all") {
    conditions.push(
      eq(
        productInvoices.status,
        query.status as ProductInvoiceRecord["status"],
      ),
    );
  }
  if (query.environment !== "all") {
    conditions.push(eq(productInvoices.environment, query.environment));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(productInvoices.accessKey, pattern),
        ilike(productInvoices.natOp, pattern),
        ilike(productInvoices.protocol, pattern),
      )!,
    );
  }

  const where = and(...conditions);

  const [items, totalRows] = await Promise.all([
    dbOrTx(tx)
      .select()
      .from(productInvoices)
      .where(where)
      .orderBy(desc(productInvoices.createdAt))
      .limit(100),
    dbOrTx(tx).select({ total: count() }).from(productInvoices).where(where),
  ]);

  return {
    items,
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function getProductInvoiceById(
  id: string,
  tx?: DbTransaction,
): Promise<ProductInvoiceRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.productInvoices.findFirst({
    where: and(
      eq(productInvoices.id, id),
      eq(productInvoices.companyId, ctx.companyId),
      isNull(productInvoices.archivedAt),
    ),
  });
}

export async function getProductInvoiceByIdInternal(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ProductInvoiceRecord | undefined> {
  return dbOrTx(tx).query.productInvoices.findFirst({
    where: and(
      eq(productInvoices.id, id),
      eq(productInvoices.companyId, companyId),
      isNull(productInvoices.archivedAt),
    ),
  });
}

export async function listProductInvoicesBySalesOrderId(
  salesOrderId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ProductInvoiceRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(productInvoices)
    .where(
      and(
        eq(productInvoices.companyId, companyId),
        eq(productInvoices.salesOrderId, salesOrderId),
        isNull(productInvoices.archivedAt),
      ),
    )
    .orderBy(desc(productInvoices.createdAt));
}

export async function listProductInvoicesByServiceOrderId(
  serviceOrderId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ProductInvoiceRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(productInvoices)
    .where(
      and(
        eq(productInvoices.companyId, companyId),
        eq(productInvoices.serviceOrderId, serviceOrderId),
        isNull(productInvoices.archivedAt),
      ),
    )
    .orderBy(desc(productInvoices.createdAt));
}

export async function createProductInvoiceRecord(
  input: typeof productInvoices.$inferInsert,
  tx: DbTransaction,
): Promise<ProductInvoiceRecord> {
  const [created] = await tx.insert(productInvoices).values(input).returning();
  return created!;
}

export async function updateProductInvoiceRecord(
  id: string,
  companyId: string,
  patch: Partial<typeof productInvoices.$inferInsert>,
  tx?: DbTransaction,
): Promise<ProductInvoiceRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(productInvoices)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(productInvoices.id, id), eq(productInvoices.companyId, companyId)))
    .returning();

  return updated;
}

export async function listProductInvoicesNeedingReconciliationInternal(
  limit = 20,
  tx?: DbTransaction,
): Promise<ProductInvoiceRecord[]> {
  const now = new Date();
  return dbOrTx(tx)
    .select()
    .from(productInvoices)
    .where(
      and(
        inArray(productInvoices.status, ["reconciliation_required", "retry_pending", "processing"]),
        or(isNull(productInvoices.nextCheckAt), lte(productInvoices.nextCheckAt, now)),
        isNull(productInvoices.archivedAt),
      ),
    )
    .orderBy(asc(productInvoices.updatedAt))
    .limit(limit);
}

export async function listProductInvoicesForGapDetection(
  issuerId: string,
  environment: "homologacao" | "producao",
  series: number,
  tx?: DbTransaction,
): Promise<Array<{ number: number; status: ProductInvoiceRecord["status"] }>> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select({
      number: productInvoices.number,
      status: productInvoices.status,
    })
    .from(productInvoices)
    .where(
      and(
        eq(productInvoices.companyId, ctx.companyId),
        eq(productInvoices.issuerId, issuerId),
        eq(productInvoices.environment, environment),
        eq(productInvoices.series, series),
      ),
    )
    .orderBy(asc(productInvoices.number));
}
