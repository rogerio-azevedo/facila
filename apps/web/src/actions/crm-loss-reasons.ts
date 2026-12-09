"use server";

import { revalidatePath } from "next/cache";

import { crmLossReasonSchema } from "@/schemas/crm-loss-reasons";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { createCrmLossReason, toggleCrmLossReason } from "@/server/dal/crm-loss-reasons";
import { can } from "@/server/policies";

export async function createCrmLossReasonAction(
  input: unknown,
): Promise<{ success: true; id: string } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }

  const parsed = crmLossReasonSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Motivo inválido." };
  }

  const created = await createCrmLossReason(parsed.data);
  revalidatePath("/crm");
  revalidatePath("/crm/settings");
  return { success: true, id: created.id };
}

export async function toggleCrmLossReasonAction(
  id: string,
  isActive: boolean,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }

  const updated = await toggleCrmLossReason(id, isActive);
  if (!updated) return { success: false, error: "Motivo não encontrado." };

  revalidatePath("/crm");
  revalidatePath("/crm/settings");
  return { success: true };
}
