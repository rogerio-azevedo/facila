"use server";

import { revalidatePath } from "next/cache";

import { crmPipelineStageSchema } from "@/schemas/crm-pipeline-stages";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { updateCrmPipelineStage } from "@/server/dal/crm-pipeline-stages";
import { can } from "@/server/policies";

export async function updateCrmPipelineStageAction(
  stageId: string,
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }

  const parsed = crmPipelineStageSchema.omit({ pipelineId: true }).partial().safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados da etapa inválidos." };
  }

  const updated = await updateCrmPipelineStage(stageId, parsed.data);
  if (!updated) return { success: false, error: "Etapa não encontrada." };

  revalidatePath("/crm");
  revalidatePath("/crm/settings");
  return { success: true };
}
