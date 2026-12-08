"use server";

import { revalidatePath } from "next/cache";

import {
  bankReconciliationRuleSchema,
  type BankReconciliationRuleFormState,
} from "@/schemas/bank-reconciliation-rules";
import {
  createBankReconciliationRule,
  deleteBankReconciliationRule,
  updateBankReconciliationRule,
} from "@/server/dal/bank-reconciliation-rules";

export async function createBankReconciliationRuleAction(
  input: unknown,
): Promise<BankReconciliationRuleFormState> {
  const parsed = bankReconciliationRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const created = await createBankReconciliationRule(parsed.data);
    revalidatePath("/banking");
    return { success: true, ruleId: created.id };
  } catch (error) {
    return {
      errors: {
        form: [
          error instanceof Error
            ? error.message
            : "Não foi possível salvar a regra de conciliação.",
        ],
      },
    };
  }
}

export async function updateBankReconciliationRuleAction(
  ruleId: string,
  input: unknown,
): Promise<BankReconciliationRuleFormState> {
  const parsed = bankReconciliationRuleSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const updated = await updateBankReconciliationRule(ruleId, parsed.data);
    if (!updated) {
      return { errors: { form: ["Regra de conciliação não encontrada."] } };
    }
    revalidatePath("/banking");
    return { success: true, ruleId: updated.id };
  } catch (error) {
    return {
      errors: {
        form: [
          error instanceof Error
            ? error.message
            : "Não foi possível atualizar a regra de conciliação.",
        ],
      },
    };
  }
}

export async function deleteBankReconciliationRuleAction(
  ruleId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const deleted = await deleteBankReconciliationRule(ruleId);
    if (!deleted) {
      return { success: false, error: "Regra não encontrada." };
    }
    revalidatePath("/banking");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Erro ao excluir regra.",
    };
  }
}
