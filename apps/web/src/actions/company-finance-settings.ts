"use server";

import { revalidatePath } from "next/cache";

import {
  companyFinanceSettingsSchema,
  type CompanyFinanceSettingsFormState,
} from "@/schemas/company-finance-settings";
import { upsertCompanyFinanceSettings } from "@/server/dal/company-finance-settings";

export async function updateCompanyFinanceSettingsAction(
  input: unknown,
): Promise<CompanyFinanceSettingsFormState> {
  const parsed = companyFinanceSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  await upsertCompanyFinanceSettings(parsed.data);
  revalidatePath("/finance/settings");
  return { success: true };
}
