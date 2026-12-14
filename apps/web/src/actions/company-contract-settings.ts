"use server";

import { revalidatePath } from "next/cache";

import { companyContractSettingsSchema } from "@/schemas/company-contract-settings";
import { upsertCompanyContractSettings } from "@/server/dal/company-contract-settings";

export async function updateCompanyContractSettingsAction(input: unknown): Promise<{
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}> {
  const parsed = companyContractSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: "Verifique os campos destacados.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  await upsertCompanyContractSettings(parsed.data);
  revalidatePath("/contracts/settings");
  revalidatePath("/contracts");
  revalidatePath("/contracts/documents");

  return { success: true };
}
