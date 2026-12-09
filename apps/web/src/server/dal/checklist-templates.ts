import "server-only";

import { and, asc, eq } from "drizzle-orm";

import type { ChecklistTemplateInput } from "@/schemas/checklist-templates";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { checklistTemplates } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ChecklistTemplateRecord = typeof checklistTemplates.$inferSelect;

export async function listChecklistTemplates(
  tx?: DbTransaction,
): Promise<ChecklistTemplateRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(checklistTemplates)
    .where(eq(checklistTemplates.companyId, ctx.companyId))
    .orderBy(asc(checklistTemplates.name));
}

export async function getChecklistTemplateById(
  id: string,
  tx?: DbTransaction,
): Promise<ChecklistTemplateRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.checklistTemplates.findFirst({
    where: and(
      eq(checklistTemplates.id, id),
      eq(checklistTemplates.companyId, ctx.companyId),
    ),
  });
}

export async function getChecklistTemplateByIdInternal(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ChecklistTemplateRecord | undefined> {
  return dbOrTx(tx).query.checklistTemplates.findFirst({
    where: and(
      eq(checklistTemplates.id, id),
      eq(checklistTemplates.companyId, companyId),
    ),
  });
}

export async function createChecklistTemplate(
  input: ChecklistTemplateInput,
  tx?: DbTransaction,
): Promise<ChecklistTemplateRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(checklistTemplates)
    .values({
      companyId: ctx.companyId,
      name: input.name,
      description: input.description ?? null,
      segmentPack: input.segmentPack ?? null,
      itemsSchema: input.itemsSchema,
      active: input.active,
    })
    .returning();

  return created!;
}

export async function deleteChecklistTemplate(
  id: string,
  tx?: DbTransaction,
): Promise<ChecklistTemplateRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [deleted] = await dbOrTx(tx)
    .delete(checklistTemplates)
    .where(
      and(eq(checklistTemplates.id, id), eq(checklistTemplates.companyId, ctx.companyId)),
    )
    .returning();

  return deleted;
}
