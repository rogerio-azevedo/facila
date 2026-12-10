"use server";

import { revalidatePath } from "next/cache";

import { companyCrmSettingsSchema } from "@/schemas/company-crm-settings";
import { upsertCompanyCrmSettings } from "@/server/dal/company-crm-settings";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export async function saveCompanyCrmSettingsAction(
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }

  const parsed = companyCrmSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Configurações do CRM inválidas.",
    };
  }

  await upsertCompanyCrmSettings(parsed.data);
  revalidatePath("/crm");
  revalidatePath("/crm/settings");
  revalidatePath("/crm/analytics");

  return { success: true };
}
