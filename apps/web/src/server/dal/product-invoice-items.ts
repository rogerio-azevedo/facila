import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { productInvoiceItems } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ProductInvoiceItemRecord = typeof productInvoiceItems.$inferSelect;

export async function listProductInvoiceItems(
  productInvoiceId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ProductInvoiceItemRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(productInvoiceItems)
    .where(
      and(
        eq(productInvoiceItems.companyId, companyId),
        eq(productInvoiceItems.productInvoiceId, productInvoiceId),
      ),
    )
    .orderBy(asc(productInvoiceItems.lineNumber));
}

export async function createProductInvoiceItemsBatch(
  rows: Array<typeof productInvoiceItems.$inferInsert>,
  tx: DbTransaction,
): Promise<ProductInvoiceItemRecord[]> {
  if (rows.length === 0) return [];
  return tx.insert(productInvoiceItems).values(rows).returning();
}
