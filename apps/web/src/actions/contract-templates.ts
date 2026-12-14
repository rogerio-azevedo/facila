"use server";

import { revalidatePath } from "next/cache";

import { contractTemplateSchema } from "@/schemas/contract-templates";
import { importStarterTemplatesForCompanyService } from "@/server/contracts/templates-service";
import { requireCompanyContext } from "@/server/dal/context";
import {
  archiveContractTemplate,
  createContractTemplate,
  updateContractTemplate,
} from "@/server/dal/contract-templates";

export async function createContractTemplateAction(input: unknown): Promise<{
  success: boolean;
  templateId?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}> {
  const parsed = contractTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Verifique os dados do modelo.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const created = await createContractTemplate(parsed.data);
  revalidatePath("/contracts/templates");
  return { success: true, templateId: created.id };
}

export async function updateContractTemplateAction(
  templateId: string,
  input: unknown,
): Promise<{
  success: boolean;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}> {
  const parsed = contractTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Verifique os dados do modelo.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const updated = await updateContractTemplate(templateId, parsed.data);
  if (!updated) {
    return { success: false, error: "Modelo não encontrado." };
  }

  revalidatePath("/contracts/templates");
  revalidatePath(`/contracts/templates/${templateId}`);
  return { success: true };
}

export async function archiveContractTemplateAction(
  templateId: string,
): Promise<{ success: boolean; error?: string }> {
  const archived = await archiveContractTemplate(templateId);
  if (!archived) {
    return { success: false, error: "Modelo não encontrado." };
  }
  revalidatePath("/contracts/templates");
  return { success: true };
}

export async function importStarterTemplatesAction(): Promise<{
  success: boolean;
  createdCount?: number;
  error?: string;
}> {
  const ctx = await requireCompanyContext();
  const result = await importStarterTemplatesForCompanyService(ctx);
  revalidatePath("/contracts/templates");
  return { success: true, createdCount: result.createdCount };
}
