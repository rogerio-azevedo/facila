import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import type { CrmPipelineStageInput } from "@/schemas/crm-pipeline-stages";
import { db, type DbTransaction } from "@/server/db";
import { crmPipelineStages } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmPipelineStageRecord = typeof crmPipelineStages.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmPipelineStagesInternal(
  companyId: string,
  pipelineId?: string,
  tx?: DbTransaction,
): Promise<CrmPipelineStageRecord[]> {
  const conditions = [
    eq(crmPipelineStages.companyId, companyId),
    isNull(crmPipelineStages.archivedAt),
  ];
  if (pipelineId) {
    conditions.push(eq(crmPipelineStages.pipelineId, pipelineId));
  }
  return dbOrTx(tx)
    .select()
    .from(crmPipelineStages)
    .where(and(...conditions))
    .orderBy(asc(crmPipelineStages.position), asc(crmPipelineStages.createdAt));
}

export async function listCrmPipelineStages(
  pipelineId?: string,
): Promise<CrmPipelineStageRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return listCrmPipelineStagesInternal(ctx.companyId, pipelineId);
}

export async function getCrmPipelineStageByIdInternal(
  companyId: string,
  stageId: string,
  tx?: DbTransaction,
): Promise<CrmPipelineStageRecord | null> {
  const row = await dbOrTx(tx).query.crmPipelineStages.findFirst({
    where: and(
      eq(crmPipelineStages.id, stageId),
      eq(crmPipelineStages.companyId, companyId),
      isNull(crmPipelineStages.archivedAt),
    ),
  });
  return row ?? null;
}

export async function createCrmPipelineStagesBatchInternal(
  companyId: string,
  items: CrmPipelineStageInput[],
  tx?: DbTransaction,
): Promise<CrmPipelineStageRecord[]> {
  if (items.length === 0) return [];
  return dbOrTx(tx)
    .insert(crmPipelineStages)
    .values(
      items.map((item) => ({
        companyId,
        pipelineId: item.pipelineId,
        name: item.name,
        kind: item.kind,
        position: item.position,
        probabilityPercent: item.probabilityPercent,
        rottingDays: item.rottingDays ?? null,
        colorToken: item.colorToken,
      })),
    )
    .returning();
}

export async function updateCrmPipelineStage(
  stageId: string,
  input: Partial<Omit<CrmPipelineStageInput, "pipelineId">>,
  tx?: DbTransaction,
): Promise<CrmPipelineStageRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }
  const [updated] = await dbOrTx(tx)
    .update(crmPipelineStages)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
      ...(input.probabilityPercent !== undefined
        ? { probabilityPercent: input.probabilityPercent }
        : {}),
      ...(input.rottingDays !== undefined ? { rottingDays: input.rottingDays } : {}),
      ...(input.colorToken !== undefined ? { colorToken: input.colorToken } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(eq(crmPipelineStages.id, stageId), eq(crmPipelineStages.companyId, ctx.companyId)),
    )
    .returning();
  return updated ?? null;
}
