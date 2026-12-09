import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { productInvoiceEvents } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ProductInvoiceEventRecord = typeof productInvoiceEvents.$inferSelect;

export async function listProductInvoiceEvents(
  productInvoiceId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ProductInvoiceEventRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(productInvoiceEvents)
    .where(
      and(
        eq(productInvoiceEvents.companyId, companyId),
        eq(productInvoiceEvents.productInvoiceId, productInvoiceId),
      ),
    )
    .orderBy(desc(productInvoiceEvents.createdAt));
}

export async function createProductInvoiceEventRecord(
  input: typeof productInvoiceEvents.$inferInsert,
  tx?: DbTransaction,
): Promise<ProductInvoiceEventRecord> {
  const [created] = await dbOrTx(tx)
    .insert(productInvoiceEvents)
    .values(input)
    .returning();
  return created!;
}

export async function updateProductInvoiceEventRecord(
  id: string,
  companyId: string,
  patch: Partial<typeof productInvoiceEvents.$inferInsert>,
  tx?: DbTransaction,
): Promise<ProductInvoiceEventRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(productInvoiceEvents)
    .set(patch)
    .where(
      and(
        eq(productInvoiceEvents.id, id),
        eq(productInvoiceEvents.companyId, companyId),
      ),
    )
    .returning();
  return updated;
}
