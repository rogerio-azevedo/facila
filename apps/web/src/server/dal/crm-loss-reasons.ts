import "server-only";

import { and, asc, eq } from "drizzle-orm";

import type { CrmLossReasonInput } from "@/schemas/crm-loss-reasons";
import { db, type DbTransaction } from "@/server/db";
import { crmLossReasons } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmLossReasonRecord = typeof crmLossReasons.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmLossReasonsInternal(
  companyId: string,
  onlyActive = false,
  tx?: DbTransaction,
): Promise<CrmLossReasonRecord[]> {
  const conditions = [eq(crmLossReasons.companyId, companyId)];
  if (onlyActive) {
    conditions.push(eq(crmLossReasons.isActive, true));
  }
  return dbOrTx(tx)
    .select()
    .from(crmLossReasons)
    .where(and(...conditions))
    .orderBy(asc(crmLossReasons.position), asc(crmLossReasons.name));
}

export async function listCrmLossReasons(onlyActive = false): Promise<CrmLossReasonRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return listCrmLossReasonsInternal(ctx.companyId, onlyActive);
}

export async function createCrmLossReasonsBatchInternal(
  companyId: string,
  names: readonly string[],
  tx?: DbTransaction,
): Promise<CrmLossReasonRecord[]> {
  if (names.length === 0) return [];
  return dbOrTx(tx)
    .insert(crmLossReasons)
    .values(
      names.map((name, idx) => ({
        companyId,
        name,
        position: idx,
        isActive: true,
      })),
    )
    .returning();
}

export async function createCrmLossReason(
  input: CrmLossReasonInput,
  tx?: DbTransaction,
): Promise<CrmLossReasonRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }
  const [created] = await dbOrTx(tx)
    .insert(crmLossReasons)
    .values({
      companyId: ctx.companyId,
      name: input.name,
      position: input.position ?? 99,
      isActive: input.isActive,
    })
    .returning();
  return created;
}

export async function toggleCrmLossReason(
  id: string,
  isActive: boolean,
  tx?: DbTransaction,
): Promise<CrmLossReasonRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }
  const [updated] = await dbOrTx(tx)
    .update(crmLossReasons)
    .set({ isActive, updatedAt: new Date() })
    .where(and(eq(crmLossReasons.id, id), eq(crmLossReasons.companyId, ctx.companyId)))
    .returning();
  return updated ?? null;
}
