import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { productInvoiceInutilizations } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ProductInvoiceInutilizationRecord =
  typeof productInvoiceInutilizations.$inferSelect;

export async function listProductInvoiceInutilizations(
  tx?: DbTransaction,
): Promise<ProductInvoiceInutilizationRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(productInvoiceInutilizations)
    .where(eq(productInvoiceInutilizations.companyId, ctx.companyId))
    .orderBy(desc(productInvoiceInutilizations.createdAt))
    .limit(100);
}

export async function createProductInvoiceInutilizationRecord(
  input: typeof productInvoiceInutilizations.$inferInsert,
  tx?: DbTransaction,
): Promise<ProductInvoiceInutilizationRecord> {
  const [created] = await dbOrTx(tx)
    .insert(productInvoiceInutilizations)
    .values(input)
    .returning();
  return created!;
}

export async function updateProductInvoiceInutilizationRecord(
  id: string,
  companyId: string,
  patch: Partial<typeof productInvoiceInutilizations.$inferInsert>,
  tx?: DbTransaction,
): Promise<ProductInvoiceInutilizationRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(productInvoiceInutilizations)
    .set(patch)
    .where(
      and(
        eq(productInvoiceInutilizations.id, id),
        eq(productInvoiceInutilizations.companyId, companyId),
      ),
    )
    .returning();
  return updated;
}
