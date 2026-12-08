"use server";

import { revalidatePath } from "next/cache";

import {
  costCenterSchema,
  costCenterUpdateSchema,
  type CostCenterFormState,
} from "@/schemas/cost-centers";
import {
  archiveCostCenter,
  createCostCenter,
  updateCostCenter,
} from "@/server/dal/cost-centers";

export async function createCostCenterAction(input: unknown): Promise<CostCenterFormState> {
  const parsed = costCenterSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const created = await createCostCenter(parsed.data);
  revalidatePath("/finance/settings");
  return { success: true, costCenterId: created.id };
}

export async function updateCostCenterAction(
  costCenterId: string,
  input: unknown,
): Promise<CostCenterFormState> {
  const parsed = costCenterUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const updated = await updateCostCenter(costCenterId, parsed.data);
  if (!updated) {
    return { errors: { form: ["Centro de custo não encontrado"] } };
  }

  revalidatePath("/finance/settings");
  return { success: true, costCenterId: updated.id };
}

export async function archiveCostCenterAction(
  costCenterId: string,
): Promise<CostCenterFormState> {
  const archived = await archiveCostCenter(costCenterId);
  if (!archived) {
    return { errors: { form: ["Centro de custo não encontrado"] } };
  }

  revalidatePath("/finance/settings");
  return { success: true, costCenterId: archived.id };
}
