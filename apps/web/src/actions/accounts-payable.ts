"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { buildInstallmentSchedule, computeSettlementOutcome } from "@/lib/billing";
import {
  accountPayableSchema,
  accountPayableUpdateSchema,
  settleAccountPayableSchema,
  type AccountPayableFormState,
} from "@/schemas/accounts-payable";
import {
  archiveAccountPayable,
  cancelAccountPayable,
  createAccountPayable,
  getAccountPayableById,
  settleAccountPayable,
  updateAccountPayable,
} from "@/server/dal/accounts-payable";
import { requireCompanyContext } from "@/server/dal/context";
import { getSupplierById } from "@/server/dal/suppliers";
import { db } from "@/server/db";
import { recordManualPayableBankTransaction } from "@/server/finance/manual-settlement-bank-tx";
import { deletePayableAttachment } from "@/server/storage/r2-payables";

export async function createAccountPayableAction(
  input: unknown,
): Promise<AccountPayableFormState> {
  const parsed = accountPayableSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const ctx = await requireCompanyContext();
  const data = parsed.data;

  let resolvedCategoryId = data.categoryId ?? null;
  if (data.supplierId) {
    const supplier = await getSupplierById(data.supplierId);
    if (!supplier) {
      return { errors: { supplierId: ["Fornecedor não encontrado"] } };
    }
    if (!resolvedCategoryId && supplier.defaultCategoryId) {
      resolvedCategoryId = supplier.defaultCategoryId;
    }
  }

  const schedule = buildInstallmentSchedule({
    totalAmount: data.amount,
    installments: data.installments,
    mode: data.installmentAmountMode,
    firstCompetenceDate: data.competenceDate,
    firstDueDate: data.dueDate,
    baseDescription: data.description,
  });

  const recurrenceGroupId = data.installments > 1 ? crypto.randomUUID() : null;

  const createdRows = await db.transaction(async (tx) => {
    const results = [];
    for (const item of schedule) {
      const row = await createAccountPayable(
        {
          supplierId: data.supplierId ?? null,
          bankAccountId: data.bankAccountId ?? null,
          categoryId: resolvedCategoryId,
          costCenterId: data.costCenterId ?? null,
          recurrenceGroupId,
          installmentNumber: item.installmentNumber,
          installmentTotal: item.installmentTotal,
          description: item.description,
          amount: item.amountNumber,
          competenceDate: item.competenceDate,
          issueDate: data.issueDate,
          dueDate: item.dueDate,
          paymentMethod: data.paymentMethod ?? null,
          barcode: data.barcode ?? null,
          documentNumber: data.documentNumber ?? null,
          notes: data.notes ?? null,
          createdByUserId: ctx.userId,
        },
        tx,
      );
      results.push(row);
    }
    return results;
  });

  revalidatePath("/accounts-payable");
  revalidatePath("/dashboard");

  return {
    success: true,
    accountPayableId: createdRows[0]?.id,
    createdIds: createdRows.map((row) => row.id),
  };
}

export async function updateAccountPayableAction(
  accountPayableId: string,
  input: unknown,
): Promise<AccountPayableFormState> {
  const parsed = accountPayableUpdateSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const row = await updateAccountPayable(accountPayableId, parsed.data);

  if (!row) {
    return {
      errors: { form: ["Conta a pagar não encontrada ou não pode ser editada"] },
    };
  }

  revalidatePath("/accounts-payable");
  revalidatePath(`/accounts-payable/${accountPayableId}`);
  revalidatePath("/dashboard");

  return { success: true, accountPayableId: row.id };
}

export async function settleAccountPayableAction(
  accountPayableId: string,
  input: unknown,
): Promise<AccountPayableFormState> {
  const parsed = settleAccountPayableSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const ctx = await requireCompanyContext();
  const before = await getAccountPayableById(accountPayableId);

  if (!before || before.status === "paid" || before.status === "canceled") {
    return {
      errors: { form: ["Conta a pagar não encontrada ou já quitada/cancelada"] },
    };
  }

  const outcome = computeSettlementOutcome({
    nominalAmount: Number(before.amount),
    previouslyPaid: Number(before.paidAmount ?? 0),
    previousInterest: Number(before.interestAmount ?? 0),
    previousFine: Number(before.fineAmount ?? 0),
    previousDiscount: Number(before.discountAmount ?? 0),
    paidNow: parsed.data.paidAmount,
    interestAmount: parsed.data.interestAmount,
    fineAmount: parsed.data.fineAmount,
    discountAmount: parsed.data.discountAmount,
  });

  const row = await db.transaction(async (tx) => {
    const settled = await settleAccountPayable(accountPayableId, parsed.data, tx);
    if (!settled) return null;

    const targetBankAccountId = parsed.data.bankAccountId ?? before.bankAccountId;
    if (targetBankAccountId && outcome.receivedNow > 0) {
      await recordManualPayableBankTransaction({
        companyId: ctx.companyId,
        bankAccountId: targetBankAccountId,
        accountPayableId: settled.id,
        description: settled.description,
        documentNumber: settled.documentNumber,
        categoryId: settled.categoryId,
        costCenterId: settled.costCenterId,
        paymentDate: parsed.data.paymentDate,
        paidNow: outcome.receivedNow,
        userId: ctx.userId,
        tx,
      });
    }

    return settled;
  });

  if (!row) {
    return {
      errors: { form: ["Conta a pagar não encontrada ou já quitada/cancelada"] },
    };
  }

  revalidatePath("/accounts-payable");
  revalidatePath(`/accounts-payable/${accountPayableId}`);
  revalidatePath("/banking");
  revalidatePath("/dashboard");

  return { success: true, accountPayableId: row.id };
}

export async function cancelAccountPayableAction(
  accountPayableId: string,
): Promise<AccountPayableFormState> {
  const existing = await getAccountPayableById(accountPayableId);

  if (!existing) {
    return {
      errors: { form: ["Conta a pagar não encontrada"] },
    };
  }

  const row = await cancelAccountPayable(accountPayableId);

  if (!row) {
    return {
      errors: { form: ["Apenas contas pendentes podem ser canceladas"] },
    };
  }

  revalidatePath("/accounts-payable");
  revalidatePath(`/accounts-payable/${accountPayableId}`);
  revalidatePath("/dashboard");

  return { success: true, accountPayableId: row.id };
}

export async function archiveAccountPayableAction(
  accountPayableId: string,
): Promise<AccountPayableFormState> {
  const existing = await getAccountPayableById(accountPayableId);

  if (!existing) {
    return {
      errors: { form: ["Conta a pagar não encontrada"] },
    };
  }

  if (existing.status === "paid" || existing.status === "partially_paid") {
    return {
      errors: { form: ["Não é possível arquivar uma conta já paga ou parcialmente paga"] },
    };
  }

  if (existing.attachmentKey) {
    try {
      await deletePayableAttachment(existing.attachmentKey);
    } catch {
      // Ignora erro ao remover anexo no R2
    }
  }

  await archiveAccountPayable(accountPayableId);

  revalidatePath("/accounts-payable");
  revalidatePath("/dashboard");
  redirect("/accounts-payable");
}
