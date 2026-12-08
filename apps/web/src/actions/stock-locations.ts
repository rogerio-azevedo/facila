"use server";

import { revalidatePath } from "next/cache";

import {
  stockLocationSchema,
  type StockLocationFormState,
} from "@/schemas/stock-locations";
import { createStockLocation, updateStockLocation } from "@/server/dal/stock-locations";

export async function createStockLocationAction(
  input: unknown,
): Promise<StockLocationFormState> {
  const parsed = stockLocationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do local de estoque.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const created = await createStockLocation(parsed.data);
    revalidatePath("/inventory");
    revalidatePath("/field");
    return { success: true, id: created.id };
  } catch {
    return { error: "Não foi possível criar o local de estoque." };
  }
}

export async function updateStockLocationAction(
  id: string,
  input: unknown,
): Promise<StockLocationFormState> {
  const parsed = stockLocationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do local de estoque.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateStockLocation(id, parsed.data);
    if (!updated) {
      return { error: "Local de estoque não encontrado." };
    }
    revalidatePath("/inventory");
    revalidatePath("/field");
    return { success: true, id: updated.id };
  } catch {
    return { error: "Não foi possível atualizar o local de estoque." };
  }
}
