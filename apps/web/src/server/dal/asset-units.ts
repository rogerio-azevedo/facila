import "server-only";

import crypto from "node:crypto";
import { and, count, desc, eq, ilike, isNull, or } from "drizzle-orm";

import type { AssetUnitInput, AssetUnitListQuery } from "@/schemas/asset-units";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { assetUnits } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type AssetUnitRecord = typeof assetUnits.$inferSelect;

function parseYmdDate(ymd: string | null | undefined): Date | null {
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export async function listAssetUnits(
  query: AssetUnitListQuery = { q: "", ownershipType: "all", status: "all" },
  tx?: DbTransaction,
): Promise<{ items: AssetUnitRecord[]; total: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(assetUnits.companyId, ctx.companyId), isNull(assetUnits.archivedAt)];

  if (query.ownershipType !== "all") {
    conditions.push(eq(assetUnits.ownershipType, query.ownershipType));
  }
  if (query.status !== "all") {
    conditions.push(eq(assetUnits.status, query.status));
  }
  if (query.clientId) {
    conditions.push(eq(assetUnits.clientId, query.clientId));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(assetUnits.name, pattern),
        ilike(assetUnits.serialNumber, pattern),
        ilike(assetUnits.imeiOrMac, pattern),
        ilike(assetUnits.brand, pattern),
        ilike(assetUnits.modelName, pattern),
      )!,
    );
  }

  const where = and(...conditions);

  const [items, totalRows] = await Promise.all([
    dbOrTx(tx)
      .select()
      .from(assetUnits)
      .where(where)
      .orderBy(desc(assetUnits.createdAt)),
    dbOrTx(tx).select({ total: count() }).from(assetUnits).where(where),
  ]);

  return {
    items,
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function listAssetUnitsByClientId(
  clientId: string,
  tx?: DbTransaction,
): Promise<AssetUnitRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(assetUnits)
    .where(
      and(
        eq(assetUnits.companyId, ctx.companyId),
        eq(assetUnits.clientId, clientId),
        isNull(assetUnits.archivedAt),
      ),
    )
    .orderBy(desc(assetUnits.createdAt));
}

export async function listAssetUnitsByContractId(
  contractId: string,
  tx?: DbTransaction,
): Promise<AssetUnitRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(assetUnits)
    .where(
      and(
        eq(assetUnits.companyId, ctx.companyId),
        eq(assetUnits.contractId, contractId),
        isNull(assetUnits.archivedAt),
      ),
    )
    .orderBy(desc(assetUnits.createdAt));
}

export async function createAssetUnit(
  input: AssetUnitInput,
  tx?: DbTransaction,
): Promise<AssetUnitRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:manage")) {
    throw new ForbiddenError();
  }

  const qrCodeToken = crypto.randomBytes(16).toString("hex");

  const [created] = await dbOrTx(tx)
    .insert(assetUnits)
    .values({
      companyId: ctx.companyId,
      productId: input.productId ?? null,
      name: input.name,
      brand: input.brand ?? null,
      modelName: input.modelName ?? null,
      serialNumber: input.serialNumber ?? null,
      imeiOrMac: input.imeiOrMac ?? null,
      qrCodeToken,
      ownershipType: input.ownershipType,
      status: input.status,
      stockLocationId: input.stockLocationId ?? null,
      clientId: input.clientId ?? null,
      addressId: input.addressId ?? null,
      contractId: input.contractId ?? null,
      installedAt: parseYmdDate(input.installedAt),
      warrantyEndsAt: parseYmdDate(input.warrantyEndsAt),
      notes: input.notes ?? null,
    })
    .returning();

  return created!;
}

export async function updateAssetUnit(
  id: string,
  input: AssetUnitInput,
  tx?: DbTransaction,
): Promise<AssetUnitRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(assetUnits)
    .set({
      productId: input.productId ?? null,
      name: input.name,
      brand: input.brand ?? null,
      modelName: input.modelName ?? null,
      serialNumber: input.serialNumber ?? null,
      imeiOrMac: input.imeiOrMac ?? null,
      ownershipType: input.ownershipType,
      status: input.status,
      stockLocationId: input.stockLocationId ?? null,
      clientId: input.clientId ?? null,
      addressId: input.addressId ?? null,
      contractId: input.contractId ?? null,
      installedAt: parseYmdDate(input.installedAt),
      warrantyEndsAt: parseYmdDate(input.warrantyEndsAt),
      notes: input.notes ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(assetUnits.id, id), eq(assetUnits.companyId, ctx.companyId)))
    .returning();

  return updated;
}

export async function archiveAssetUnit(
  id: string,
  tx?: DbTransaction,
): Promise<AssetUnitRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:manage")) {
    throw new ForbiddenError();
  }

  const [archived] = await dbOrTx(tx)
    .update(assetUnits)
    .set({
      status: "retired",
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(assetUnits.id, id), eq(assetUnits.companyId, ctx.companyId)))
    .returning();

  return archived;
}

export async function getAssetUnitById(
  id: string,
  tx?: DbTransaction,
): Promise<AssetUnitRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.assetUnits.findFirst({
    where: and(
      eq(assetUnits.id, id),
      eq(assetUnits.companyId, ctx.companyId),
      isNull(assetUnits.archivedAt),
    ),
  });
}

export async function getAssetUnitByQrTokenInternal(
  token: string,
  tx?: DbTransaction,
): Promise<AssetUnitRecord | undefined> {
  if (!token || token.length < 16) return undefined;
  return dbOrTx(tx).query.assetUnits.findFirst({
    where: and(eq(assetUnits.qrCodeToken, token), isNull(assetUnits.archivedAt)),
  });
}
