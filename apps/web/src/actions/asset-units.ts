"use server";

import { revalidatePath } from "next/cache";

import { assetUnitSchema, type AssetUnitFormState } from "@/schemas/asset-units";
import { archiveAssetUnit, createAssetUnit, updateAssetUnit } from "@/server/dal/asset-units";

export async function createAssetUnitAction(input: unknown): Promise<AssetUnitFormState> {
  const parsed = assetUnitSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do equipamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const created = await createAssetUnit(parsed.data);
    revalidatePath("/assets");
    if (created.clientId) revalidatePath(`/clients/${created.clientId}`);
    if (created.contractId) revalidatePath(`/contracts/${created.contractId}`);
    return { success: true, id: created.id };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("unique")) {
      return { error: "Já existe um ativo ativo com este número de série." };
    }
    return { error: "Não foi possível cadastrar o equipamento/ativo." };
  }
}

export async function updateAssetUnitAction(
  id: string,
  input: unknown,
): Promise<AssetUnitFormState> {
  const parsed = assetUnitSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do equipamento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateAssetUnit(id, parsed.data);
    if (!updated) {
      return { error: "Equipamento não encontrado." };
    }
    revalidatePath("/assets");
    if (updated.clientId) revalidatePath(`/clients/${updated.clientId}`);
    if (updated.contractId) revalidatePath(`/contracts/${updated.contractId}`);
    return { success: true, id: updated.id };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("unique")) {
      return { error: "Já existe outro ativo com este número de série." };
    }
    return { error: "Não foi possível atualizar o equipamento." };
  }
}

export async function archiveAssetUnitAction(id: string): Promise<AssetUnitFormState> {
  try {
    const archived = await archiveAssetUnit(id);
    if (!archived) {
      return { error: "Equipamento não encontrado." };
    }
    revalidatePath("/assets");
    if (archived.clientId) revalidatePath(`/clients/${archived.clientId}`);
    if (archived.contractId) revalidatePath(`/contracts/${archived.contractId}`);
    return { success: true, id: archived.id };
  } catch {
    return { error: "Não foi possível baixar o equipamento." };
  }
}
