"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";

import {
  bankTransferSchema,
  manualBankTransactionSchema,
  matchBankTransactionSchema,
  openingBalanceSchema,
  updateBankTransactionCategorySchema,
  type BankTransactionFormState,
} from "@/schemas/bank-transactions";
import {
  matchBankTransactionService,
  unmatchBankTransactionService,
} from "@/server/banking/reconciliation";
import { getBankAccountById } from "@/server/dal/bank-accounts";
import {
  computeStatementFingerprint,
  createPairedTransferTransactions,
  ignoreBankTransaction,
  insertBankTransactionForCompany,
  updateBankTransactionCategory,
  upsertOpeningBalanceTransaction,
} from "@/server/dal/bank-transactions";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function createManualBankTransactionAction(
  input: unknown,
): Promise<BankTransactionFormState> {
  const parsed = manualBankTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  const account = await getBankAccountById(parsed.data.bankAccountId);
  if (!account) {
    return { errors: { bankAccountId: ["Conta bancária não encontrada."] } };
  }

  const postedAtYmd = parsed.data.postedAt.toISOString().slice(0, 10);
  const row = await insertBankTransactionForCompany({
    companyId: ctx.companyId,
    bankAccountId: parsed.data.bankAccountId,
    postedAt: parsed.data.postedAt,
    amount: parsed.data.amount,
    description: parsed.data.description,
    documentNumber: parsed.data.documentNumber,
    fingerprintHash: computeStatementFingerprint({
      postedAtYmd,
      amount: parsed.data.amount,
      description: parsed.data.description,
    }),
    source: "manual",
    importBatchId: `manual:${crypto.randomUUID()}`,
    status: parsed.data.categoryId ? "matched" : "unmatched",
    categoryId: parsed.data.categoryId,
    costCenterId: parsed.data.costCenterId,
    matchedAt: parsed.data.categoryId ? new Date() : null,
    matchedByUserId: parsed.data.categoryId ? ctx.userId : null,
    notes: parsed.data.notes,
  });

  revalidatePath("/banking");
  revalidatePath("/dashboard");

  return { success: true, transactionId: row.id };
}

export async function setOpeningBalanceAction(
  input: unknown,
): Promise<BankTransactionFormState> {
  const parsed = openingBalanceSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const account = await getBankAccountById(parsed.data.bankAccountId);
  if (!account) {
    return { errors: { form: ["Conta bancária não encontrada."] } };
  }

  try {
    const row = await upsertOpeningBalanceTransaction(parsed.data);
    revalidatePath("/banking");
    revalidatePath("/dashboard");
    return { success: true, transactionId: row.id };
  } catch (error) {
    return {
      errors: {
        form: [
          error instanceof Error ? error.message : "Erro ao salvar saldo inicial.",
        ],
      },
    };
  }
}

export async function createBankTransferAction(
  input: unknown,
): Promise<BankTransactionFormState> {
  const parsed = bankTransferSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const [fromAccount, toAccount] = await Promise.all([
    getBankAccountById(parsed.data.fromBankAccountId),
    getBankAccountById(parsed.data.toBankAccountId),
  ]);

  if (!fromAccount) {
    return { errors: { fromBankAccountId: ["Conta de origem não encontrada."] } };
  }
  if (!toAccount) {
    return { errors: { toBankAccountId: ["Conta de destino não encontrada."] } };
  }

  try {
    const result = await db.transaction((tx) =>
      createPairedTransferTransactions(
        {
          fromBankAccountId: fromAccount.id,
          toBankAccountId: toAccount.id,
          fromAccountName: fromAccount.name,
          toAccountName: toAccount.name,
          postedAt: parsed.data.postedAt,
          amount: parsed.data.amount,
          description: parsed.data.description,
        },
        tx,
      ),
    );

    revalidatePath("/banking");
    revalidatePath("/dashboard");

    return { success: true, transactionId: result.debitTx.id };
  } catch (error) {
    return {
      errors: {
        form: [
          error instanceof Error ? error.message : "Erro ao registrar transferência.",
        ],
      },
    };
  }
}

export async function matchBankTransactionAction(
  input: unknown,
): Promise<BankTransactionFormState> {
  const parsed = matchBankTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const result = await matchBankTransactionService(parsed.data);
    if (!result.ok) {
      return { errors: { form: [result.error] } };
    }

    revalidatePath("/banking");
    revalidatePath("/accounts-receivable");
    revalidatePath("/accounts-payable");
    revalidatePath("/dashboard");

    return { success: true, transactionId: parsed.data.transactionId };
  } catch (error) {
    return {
      errors: {
        form: [
          error instanceof Error ? error.message : "Não foi possível conciliar o lançamento.",
        ],
      },
    };
  }
}

export async function updateBankTransactionCategoryAction(
  input: unknown,
): Promise<{ success: boolean; error?: string }> {
  const parsed = updateBankTransactionCategorySchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados de categoria inválidos." };
  }

  try {
    const updated = await updateBankTransactionCategory(parsed.data);
    if (!updated) {
      return { success: false, error: "Lançamento bancário não encontrado." };
    }
    revalidatePath("/banking");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Não foi possível atualizar a categoria.",
    };
  }
}

export async function ignoreBankTransactionAction(
  transactionId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const updated = await ignoreBankTransaction(transactionId);
    if (!updated) {
      return {
        success: false,
        error: "Lançamento não encontrado ou já conciliado.",
      };
    }
    revalidatePath("/banking");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Erro ao ignorar lançamento.",
    };
  }
}

export async function unmatchBankTransactionAction(
  transactionId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const result = await unmatchBankTransactionService(transactionId);
    if (!result.ok) {
      return { success: false, error: result.error };
    }

    revalidatePath("/banking");
    revalidatePath("/accounts-receivable");
    revalidatePath("/accounts-payable");
    revalidatePath("/dashboard");

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível desfazer a conciliação.",
    };
  }
}
