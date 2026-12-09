import "server-only";

import type { StockMovementType } from "@facila/shared";
import { and, desc, eq } from "drizzle-orm";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { stockMovements } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type StockMovementRecord = typeof stockMovements.$inferSelect;

export async function listStockMovements(
  filters: { productId?: string; locationId?: string; limit?: number } = {},
  tx?: DbTransaction,
): Promise<StockMovementRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-movements:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(stockMovements.companyId, ctx.companyId)];
  if (filters.productId) {
    conditions.push(eq(stockMovements.productId, filters.productId));
  }
  if (filters.locationId) {
    conditions.push(eq(stockMovements.locationId, filters.locationId));
  }

  return dbOrTx(tx)
    .select()
    .from(stockMovements)
    .where(and(...conditions))
    .orderBy(desc(stockMovements.createdAt))
    .limit(filters.limit ?? 100);
}

export async function recordStockMovement(
  input: {
    companyId: string;
    productId: string;
    locationId: string;
    counterpartyLocationId?: string | null;
    movementType: StockMovementType;
    quantityDelta: number;
    balanceAfter: number;
    unitCost?: number | null;
    serialNumbers?: string[];
    salesOrderId?: string | null;
    serviceOrderId?: string | null;
    notes?: string | null;
    createdByUserId?: string | null;
  },
  tx: DbTransaction,
): Promise<StockMovementRecord> {
  const [created] = await tx
    .insert(stockMovements)
    .values({
      companyId: input.companyId,
      productId: input.productId,
      locationId: input.locationId,
      counterpartyLocationId: input.counterpartyLocationId ?? null,
      movementType: input.movementType,
      quantityDelta: input.quantityDelta.toFixed(4),
      balanceAfter: input.balanceAfter.toFixed(4),
      unitCost:
        input.unitCost !== undefined && input.unitCost !== null
          ? input.unitCost.toFixed(4)
          : null,
      serialNumbers: input.serialNumbers ?? [],
      salesOrderId: input.salesOrderId ?? null,
      serviceOrderId: input.serviceOrderId ?? null,
      notes: input.notes ?? null,
      createdByUserId: input.createdByUserId ?? null,
    })
    .returning();

  return created!;
}
