"use server";

import { revalidatePath } from "next/cache";

import { checklistTemplateSchema } from "@/schemas/checklist-templates";
import {
  createChecklistTemplate,
  deleteChecklistTemplate,
} from "@/server/dal/checklist-templates";

export async function createChecklistTemplateAction(input: unknown) {
  const parsed = checklistTemplateSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos do checklist." };
  }

  try {
    const created = await createChecklistTemplate(parsed.data);
    revalidatePath("/service-orders/settings");
    revalidatePath("/service-orders");
    return { success: true, id: created.id };
  } catch {
    return { error: "Não foi possível salvar o modelo de checklist." };
  }
}

export async function deleteChecklistTemplateAction(id: string) {
  try {
    await deleteChecklistTemplate(id);
    revalidatePath("/service-orders/settings");
    return { success: true };
  } catch {
    return { error: "Não foi possível remover o modelo de checklist." };
  }
}
