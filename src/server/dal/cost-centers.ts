import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import type { CostCenterInput } from "@/schemas/cost-centers";
import { db, type DbTransaction } from "@/server/db";
import { costCenters } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CostCenterRecord = typeof costCenters.$inferSelect;

export type CostCenterOption = {
  id: string;
  code: string | null;
  name: string;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCostCenters(): Promise<CostCenterRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "cost-centers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select()
    .from(costCenters)
    .where(and(eq(costCenters.companyId, ctx.companyId), isNull(costCenters.archivedAt)))
    .orderBy(asc(costCenters.code), asc(costCenters.name));
}

export async function listCostCenterOptions(): Promise<CostCenterOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "cost-centers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: costCenters.id,
      code: costCenters.code,
      name: costCenters.name,
    })
    .from(costCenters)
    .where(
      and(
        eq(costCenters.companyId, ctx.companyId),
        eq(costCenters.status, "active"),
        isNull(costCenters.archivedAt),
      ),
    )
    .orderBy(asc(costCenters.code), asc(costCenters.name));
}

export async function createCostCenter(
  input: CostCenterInput,
  tx?: DbTransaction,
): Promise<CostCenterRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "cost-centers:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(costCenters)
    .values({
      companyId: ctx.companyId,
      code: input.code,
      name: input.name,
    })
    .returning();

  return created!;
}

export async function updateCostCenter(
  costCenterId: string,
  input: CostCenterInput,
  tx?: DbTransaction,
): Promise<CostCenterRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "cost-centers:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(costCenters)
    .set({
      code: input.code,
      name: input.name,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(costCenters.companyId, ctx.companyId),
        eq(costCenters.id, costCenterId),
        isNull(costCenters.archivedAt),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function archiveCostCenter(
  costCenterId: string,
  tx?: DbTransaction,
): Promise<CostCenterRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "cost-centers:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(costCenters)
    .set({
      status: "archived",
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(costCenters.companyId, ctx.companyId),
        eq(costCenters.id, costCenterId),
        isNull(costCenters.archivedAt),
      ),
    )
    .returning();

  return updated ?? null;
}
