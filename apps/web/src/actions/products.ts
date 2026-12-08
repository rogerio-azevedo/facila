"use server";

import { revalidatePath } from "next/cache";

import { productSchema, type ProductFormState } from "@/schemas/products";
import { archiveProduct, createProduct, updateProduct } from "@/server/dal/products";

export async function createProductAction(input: unknown): Promise<ProductFormState> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do produto.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const created = await createProduct(parsed.data);
    revalidatePath("/products");
    revalidatePath("/inventory");
    return { success: true, id: created.id };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("unique")) {
      return { error: "Já existe um produto cadastrado com este SKU." };
    }
    return { error: "Não foi possível cadastrar o produto." };
  }
}

export async function updateProductAction(
  id: string,
  input: unknown,
): Promise<ProductFormState> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do produto.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateProduct(id, parsed.data);
    if (!updated) {
      return { error: "Produto não encontrado." };
    }
    revalidatePath("/products");
    revalidatePath("/inventory");
    return { success: true, id: updated.id };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("unique")) {
      return { error: "Já existe outro produto cadastrado com este SKU." };
    }
    return { error: "Não foi possível atualizar o produto." };
  }
}

export async function archiveProductAction(id: string): Promise<ProductFormState> {
  try {
    const archived = await archiveProduct(id);
    if (!archived) {
      return { error: "Produto não encontrado." };
    }
    revalidatePath("/products");
    revalidatePath("/inventory");
    return { success: true, id: archived.id };
  } catch {
    return { error: "Não foi possível arquivar o produto." };
  }
}
