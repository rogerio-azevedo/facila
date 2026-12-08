"use server";

import { revalidatePath } from "next/cache";

import { supplierSchema, type SupplierFormState } from "@/schemas/suppliers";
import { archiveSupplier, createSupplier, updateSupplier } from "@/server/dal/suppliers";

export async function createSupplierAction(input: unknown): Promise<SupplierFormState> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const created = await createSupplier(parsed.data);
  revalidatePath("/suppliers");
  return { success: true, supplierId: created.id };
}

export async function updateSupplierAction(
  supplierId: string,
  input: unknown,
): Promise<SupplierFormState> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const updated = await updateSupplier(supplierId, parsed.data);
  if (!updated) {
    return { errors: { form: ["Fornecedor não encontrado"] } };
  }

  revalidatePath("/suppliers");
  return { success: true, supplierId: updated.id };
}

export async function archiveSupplierAction(supplierId: string): Promise<SupplierFormState> {
  const archived = await archiveSupplier(supplierId);
  if (!archived) {
    return { errors: { form: ["Fornecedor não encontrado"] } };
  }

  revalidatePath("/suppliers");
  return { success: true, supplierId: archived.id };
}
