"use server";

import { revalidatePath } from "next/cache";

import { bankAccountSchema, type BankAccountFormState } from "@/schemas/bank-accounts";
import {
  archiveBankAccount,
  createBankAccount,
  updateBankAccount,
} from "@/server/dal/bank-accounts";

export async function createBankAccountAction(input: unknown): Promise<BankAccountFormState> {
  const parsed = bankAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const created = await createBankAccount(parsed.data);
  revalidatePath("/banking");
  revalidatePath("/clients");
  revalidatePath("/issuers");
  return { success: true, bankAccountId: created.id };
}

export async function updateBankAccountAction(
  bankAccountId: string,
  input: unknown,
): Promise<BankAccountFormState> {
  const parsed = bankAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const updated = await updateBankAccount(bankAccountId, parsed.data);
  if (!updated) {
    return { errors: { form: ["Conta bancária não encontrada"] } };
  }

  revalidatePath("/banking");
  revalidatePath("/clients");
  revalidatePath("/issuers");
  return { success: true, bankAccountId: updated.id };
}

export async function archiveBankAccountAction(
  bankAccountId: string,
): Promise<BankAccountFormState> {
  const archived = await archiveBankAccount(bankAccountId);
  if (!archived) {
    return { errors: { form: ["Conta bancária não encontrada"] } };
  }

  revalidatePath("/banking");
  revalidatePath("/clients");
  revalidatePath("/issuers");
  return { success: true, bankAccountId };
}
