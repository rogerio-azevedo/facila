import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { parseYmdToUtcDate } from "@/lib/preventive-schedule";
import type { ContractServicePlanCreateInput } from "@/schemas/contract-service-plans";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { contractServicePlans } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ContractServicePlanRecord = typeof contractServicePlans.$inferSelect;

export async function listContractServicePlans(
  tx?: DbTransaction,
): Promise<ContractServicePlanRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(contractServicePlans)
    .where(eq(contractServicePlans.companyId, ctx.companyId))
    .orderBy(asc(contractServicePlans.nextRunDate));
}

export async function listActiveContractServicePlansInternal(
  companyId?: string,
  tx?: DbTransaction,
): Promise<ContractServicePlanRecord[]> {
  const conditions = [eq(contractServicePlans.active, true)];
  if (companyId) {
    conditions.push(eq(contractServicePlans.companyId, companyId));
  }

  return dbOrTx(tx)
    .select()
    .from(contractServicePlans)
    .where(and(...conditions))
    .orderBy(asc(contractServicePlans.nextRunDate));
}

export async function createContractServicePlan(
  input: ContractServicePlanCreateInput,
  tx?: DbTransaction,
): Promise<ContractServicePlanRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(contractServicePlans)
    .values({
      companyId: ctx.companyId,
      contractId: input.contractId,
      name: input.name,
      typeId: input.typeId ?? null,
      checklistTemplateId: input.checklistTemplateId ?? null,
      defaultTechnicianId: input.defaultTechnicianId ?? null,
      frequency: input.frequency,
      dayOfMonth: input.dayOfMonth,
      leadDays: input.leadDays,
      nextRunDate: parseYmdToUtcDate(input.nextRunDate),
      notes: input.notes ?? null,
      active: true,
    })
    .returning();

  return created!;
}

export async function toggleContractServicePlanActive(
  id: string,
  active: boolean,
  tx?: DbTransaction,
): Promise<ContractServicePlanRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(contractServicePlans)
    .set({ active, updatedAt: new Date() })
    .where(
      and(
        eq(contractServicePlans.id, id),
        eq(contractServicePlans.companyId, ctx.companyId),
      ),
    )
    .returning();

  return updated;
}

export async function deleteContractServicePlan(
  id: string,
  tx?: DbTransaction,
): Promise<ContractServicePlanRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [deleted] = await dbOrTx(tx)
    .delete(contractServicePlans)
    .where(
      and(
        eq(contractServicePlans.id, id),
        eq(contractServicePlans.companyId, ctx.companyId),
      ),
    )
    .returning();

  return deleted;
}

export async function markContractServicePlanExecutedInternal(
  planId: string,
  companyId: string,
  patch: {
    lastRunDate: Date;
    nextRunDate: Date;
    lastGeneratedOrderId: string;
  },
  tx: DbTransaction,
): Promise<void> {
  await tx
    .update(contractServicePlans)
    .set({
      lastRunDate: patch.lastRunDate,
      nextRunDate: patch.nextRunDate,
      lastGeneratedOrderId: patch.lastGeneratedOrderId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contractServicePlans.id, planId),
        eq(contractServicePlans.companyId, companyId),
      ),
    );
}
