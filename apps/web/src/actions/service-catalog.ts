"use server";

import { revalidatePath } from "next/cache";

import {
  serviceCatalogSchema,
  type ServiceCatalogFormState,
} from "@/schemas/service-catalog";
import {
  archiveServiceCatalogItem,
  createServiceCatalogItem,
  updateServiceCatalogItem,
} from "@/server/dal/service-catalog";

export async function createServiceCatalogAction(
  input: unknown,
): Promise<ServiceCatalogFormState> {
  const parsed = serviceCatalogSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do serviço.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const created = await createServiceCatalogItem(parsed.data);
    revalidatePath("/services");
    return { success: true, id: created.id };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("unique")) {
      return { error: "Já existe um serviço cadastrado com este código." };
    }
    return { error: "Não foi possível cadastrar o serviço." };
  }
}

export async function updateServiceCatalogAction(
  id: string,
  input: unknown,
): Promise<ServiceCatalogFormState> {
  const parsed = serviceCatalogSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do serviço.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateServiceCatalogItem(id, parsed.data);
    if (!updated) {
      return { error: "Serviço não encontrado." };
    }
    revalidatePath("/services");
    return { success: true, id: updated.id };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("unique")) {
      return { error: "Já existe outro serviço cadastrado com este código." };
    }
    return { error: "Não foi possível atualizar o serviço." };
  }
}

export async function archiveServiceCatalogAction(
  id: string,
): Promise<ServiceCatalogFormState> {
  try {
    const archived = await archiveServiceCatalogItem(id);
    if (!archived) {
      return { error: "Serviço não encontrado." };
    }
    revalidatePath("/services");
    return { success: true, id: archived.id };
  } catch {
    return { error: "Não foi possível arquivar o serviço." };
  }
}
