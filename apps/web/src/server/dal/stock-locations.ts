import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";

import type { StockLocationInput } from "@/schemas/stock-locations";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { stockLocations } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type StockLocationRecord = typeof stockLocations.$inferSelect;

export async function ensureDefaultStockLocationForCompany(
  companyId: string,
  tx?: DbTransaction,
): Promise<StockLocationRecord> {
  const existing = await dbOrTx(tx).query.stockLocations.findFirst({
    where: and(eq(stockLocations.companyId, companyId), eq(stockLocations.isDefault, true)),
  });
  if (existing) {
    return existing;
  }

  const [created] = await dbOrTx(tx)
    .insert(stockLocations)
    .values({
      companyId,
      name: "Estoque Principal",
      code: "MAIN",
      type: "warehouse",
      isDefault: true,
      active: true,
    })
    .returning();

  return created!;
}

export async function listStockLocations(
  tx?: DbTransaction,
): Promise<StockLocationRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-locations:read")) {
    throw new ForbiddenError();
  }

  if (ctx.role === "technician") {
    return dbOrTx(tx)
      .select()
      .from(stockLocations)
      .where(
        and(
          eq(stockLocations.companyId, ctx.companyId),
          eq(stockLocations.technicianUserId, ctx.userId),
          eq(stockLocations.active, true),
        ),
      )
      .orderBy(asc(stockLocations.name));
  }

  return dbOrTx(tx)
    .select()
    .from(stockLocations)
    .where(eq(stockLocations.companyId, ctx.companyId))
    .orderBy(desc(stockLocations.isDefault), asc(stockLocations.name));
}

export async function getStockLocationById(
  id: string,
  tx?: DbTransaction,
): Promise<StockLocationRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-locations:read")) {
    throw new ForbiddenError();
  }

  const row = await dbOrTx(tx).query.stockLocations.findFirst({
    where: and(eq(stockLocations.id, id), eq(stockLocations.companyId, ctx.companyId)),
  });

  if (row && ctx.role === "technician" && row.technicianUserId !== ctx.userId) {
    throw new ForbiddenError();
  }

  return row;
}

export async function createStockLocation(
  input: StockLocationInput,
  tx?: DbTransaction,
): Promise<StockLocationRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-locations:manage")) {
    throw new ForbiddenError();
  }

  if (input.isDefault) {
    await dbOrTx(tx)
      .update(stockLocations)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(and(eq(stockLocations.companyId, ctx.companyId), eq(stockLocations.isDefault, true)));
  }

  const [created] = await dbOrTx(tx)
    .insert(stockLocations)
    .values({
      companyId: ctx.companyId,
      name: input.name,
      code: input.code ?? null,
      type: input.type,
      technicianUserId: input.type === "technician_van" ? input.technicianUserId ?? null : null,
      isDefault: input.isDefault,
      active: input.active,
      notes: input.notes ?? null,
    })
    .returning();

  return created!;
}

export async function updateStockLocation(
  id: string,
  input: StockLocationInput,
  tx?: DbTransaction,
): Promise<StockLocationRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-locations:manage")) {
    throw new ForbiddenError();
  }

  if (input.isDefault) {
    await dbOrTx(tx)
      .update(stockLocations)
      .set({ isDefault: false, updatedAt: new Date() })
      .where(and(eq(stockLocations.companyId, ctx.companyId), eq(stockLocations.isDefault, true)));
  }

  const [updated] = await dbOrTx(tx)
    .update(stockLocations)
    .set({
      name: input.name,
      code: input.code ?? null,
      type: input.type,
      technicianUserId: input.type === "technician_van" ? input.technicianUserId ?? null : null,
      isDefault: input.isDefault,
      active: input.active,
      notes: input.notes ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(stockLocations.id, id), eq(stockLocations.companyId, ctx.companyId)))
    .returning();

  return updated;
}

export async function listTechnicianStockLocationsInternal(
  companyId: string,
  userId: string,
  tx?: DbTransaction,
): Promise<StockLocationRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(stockLocations)
    .where(
      and(
        eq(stockLocations.companyId, companyId),
        eq(stockLocations.technicianUserId, userId),
        eq(stockLocations.active, true),
      ),
    )
    .orderBy(asc(stockLocations.name));
}
