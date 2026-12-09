"use server";

import { revalidatePath } from "next/cache";

import { DEFAULT_CRM_PIPELINE_STAGES } from "@/lib/crm-helpers";
import { crmPipelineSchema } from "@/schemas/crm-pipelines";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { createCrmPipelineStagesBatchInternal } from "@/server/dal/crm-pipeline-stages";
import { createCrmPipelineInternal, updateCrmPipeline } from "@/server/dal/crm-pipelines";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function createCrmPipelineAction(
  input: unknown,
): Promise<{ success: true; pipelineId: string } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }

  const parsed = crmPipelineSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados do funil inválidos." };
  }

  const pipelineId = await db.transaction(async (tx) => {
    const pipeline = await createCrmPipelineInternal(ctx.companyId, parsed.data, tx);
    await createCrmPipelineStagesBatchInternal(
      ctx.companyId,
      DEFAULT_CRM_PIPELINE_STAGES.map((stage) => ({
        pipelineId: pipeline.id,
        name: stage.name,
        kind: stage.kind,
        position: stage.position,
        probabilityPercent: stage.probabilityPercent,
        rottingDays: stage.rottingDays,
        colorToken: stage.colorToken as "sky" | "primary" | "warning" | "success" | "destructive",
      })),
      tx,
    );
    return pipeline.id;
  });

  revalidatePath("/crm");
  revalidatePath("/crm/settings");
  return { success: true, pipelineId };
}

export async function updateCrmPipelineAction(
  pipelineId: string,
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }
  const parsed = crmPipelineSchema.partial().safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const updated = await updateCrmPipeline(pipelineId, parsed.data);
  if (!updated) return { success: false, error: "Funil não encontrado." };

  revalidatePath("/crm");
  revalidatePath("/crm/settings");
  return { success: true };
}
