import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import type { CrmPipelineInput } from "@/schemas/crm-pipelines";
import { db, type DbTransaction } from "@/server/db";
import { crmPipelines } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmPipelineRecord = typeof crmPipelines.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmPipelinesInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CrmPipelineRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(crmPipelines)
    .where(and(eq(crmPipelines.companyId, companyId), isNull(crmPipelines.archivedAt)))
    .orderBy(asc(crmPipelines.position), asc(crmPipelines.createdAt));
}

export async function listCrmPipelines(): Promise<CrmPipelineRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return listCrmPipelinesInternal(ctx.companyId);
}

export async function getCrmPipelineById(
  pipelineId: string,
  tx?: DbTransaction,
): Promise<CrmPipelineRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  const row = await dbOrTx(tx).query.crmPipelines.findFirst({
    where: and(
      eq(crmPipelines.id, pipelineId),
      eq(crmPipelines.companyId, ctx.companyId),
      isNull(crmPipelines.archivedAt),
    ),
  });
  return row ?? null;
}

export async function createCrmPipelineInternal(
  companyId: string,
  input: CrmPipelineInput,
  tx?: DbTransaction,
): Promise<CrmPipelineRecord> {
  const [created] = await dbOrTx(tx)
    .insert(crmPipelines)
    .values({
      companyId,
      name: input.name,
      description: input.description ?? null,
      isDefault: input.isDefault ?? false,
      position: input.position ?? 0,
    })
    .returning();
  return created;
}

export async function createCrmPipeline(
  input: CrmPipelineInput,
  tx?: DbTransaction,
): Promise<CrmPipelineRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }
  return createCrmPipelineInternal(ctx.companyId, input, tx);
}

export async function updateCrmPipeline(
  pipelineId: string,
  input: Partial<CrmPipelineInput>,
  tx?: DbTransaction,
): Promise<CrmPipelineRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }
  const [updated] = await dbOrTx(tx)
    .update(crmPipelines)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
      ...(input.position !== undefined ? { position: input.position } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(crmPipelines.id, pipelineId), eq(crmPipelines.companyId, ctx.companyId)))
    .returning();
  return updated ?? null;
}
