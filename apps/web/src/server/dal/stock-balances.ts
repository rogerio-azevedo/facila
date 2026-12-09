import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { computeNextBalance } from "@/lib/inventory-math";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { stockBalances } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type StockBalanceRecord = typeof stockBalances.$inferSelect;

export async function listStockBalances(
  filters: { locationIds?: string[]; productId?: string } = {},
  tx?: DbTransaction,
): Promise<StockBalanceRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-locations:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(stockBalances.companyId, ctx.companyId)];
  if (filters.locationIds && filters.locationIds.length > 0) {
    conditions.push(inArray(stockBalances.locationId, filters.locationIds));
  }
  if (filters.productId) {
    conditions.push(eq(stockBalances.productId, filters.productId));
  }

  return dbOrTx(tx)
    .select()
    .from(stockBalances)
    .where(and(...conditions));
}

export async function applyBalanceDeltaAtomic(
  params: {
    companyId: string;
    productId: string;
    locationId: string;
    delta: number;
    allowNegative?: boolean;
  },
  tx: DbTransaction,
): Promise<{ balance: StockBalanceRecord; balanceAfter: number }> {
  const existingRows = await tx
    .select()
    .from(stockBalances)
    .where(
      and(
        eq(stockBalances.companyId, params.companyId),
        eq(stockBalances.productId, params.productId),
        eq(stockBalances.locationId, params.locationId),
      ),
    )
    .for("update");

  const existing = existingRows[0];
  const currentQty = existing ? Number(existing.quantity) : 0;
  const nextQty = computeNextBalance(currentQty, params.delta);

  if (!params.allowNegative && nextQty < 0) {
    throw new Error(
      `Saldo insuficiente no local selecionado (disponível: ${currentQty}, saída solicitada: ${Math.abs(params.delta)}).`,
    );
  }

  if (existing) {
    const [updated] = await tx
      .update(stockBalances)
      .set({
        quantity: nextQty.toFixed(4),
        updatedAt: new Date(),
      })
      .where(eq(stockBalances.id, existing.id))
      .returning();

    return { balance: updated!, balanceAfter: nextQty };
  }

  const [created] = await tx
    .insert(stockBalances)
    .values({
      companyId: params.companyId,
      productId: params.productId,
      locationId: params.locationId,
      quantity: nextQty.toFixed(4),
      reservedQuantity: sql`'0'`,
    })
    .returning();

  return { balance: created!, balanceAfter: nextQty };
}

export async function listStockBalancesForCompanyInternal(
  companyId: string,
  locationIds: string[],
  tx?: DbTransaction,
): Promise<StockBalanceRecord[]> {
  if (locationIds.length === 0) return [];
  return dbOrTx(tx)
    .select()
    .from(stockBalances)
    .where(
      and(
        eq(stockBalances.companyId, companyId),
        inArray(stockBalances.locationId, locationIds),
      ),
    );
}
