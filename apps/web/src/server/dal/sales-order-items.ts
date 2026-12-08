import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { salesOrderItems } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type SalesOrderItemRecord = typeof salesOrderItems.$inferSelect;

export async function listSalesOrderItems(
  salesOrderId: string,
  tx?: DbTransaction,
): Promise<SalesOrderItemRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(salesOrderItems)
    .where(
      and(
        eq(salesOrderItems.companyId, ctx.companyId),
        eq(salesOrderItems.salesOrderId, salesOrderId),
      ),
    )
    .orderBy(asc(salesOrderItems.lineNumber));
}

export async function createSalesOrderItemsBatch(
  items: Array<{
    companyId: string;
    salesOrderId: string;
    productId: string;
    lineNumber: number;
    sku: string;
    description: string;
    ncm: string | null;
    cest: string | null;
    cfop: string | null;
    unit: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    discount: number;
    totalPrice: number;
    serialNumbers: string[];
    fiscalSnapshot: Record<string, unknown> | null;
  }>,
  tx: DbTransaction,
): Promise<SalesOrderItemRecord[]> {
  if (items.length === 0) return [];

  return tx
    .insert(salesOrderItems)
    .values(
      items.map((item) => ({
        companyId: item.companyId,
        salesOrderId: item.salesOrderId,
        productId: item.productId,
        lineNumber: item.lineNumber,
        sku: item.sku,
        description: item.description,
        ncm: item.ncm,
        cest: item.cest,
        cfop: item.cfop,
        unit: item.unit,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.unitPrice.toFixed(4),
        unitCost: item.unitCost.toFixed(4),
        discount: item.discount.toFixed(2),
        totalPrice: item.totalPrice.toFixed(2),
        serialNumbers: item.serialNumbers,
        fiscalSnapshot: item.fiscalSnapshot,
      })),
    )
    .returning();
}
