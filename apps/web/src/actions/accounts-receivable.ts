"use server";

import { revalidatePath } from "next/cache";

import { buildInstallmentSchedule, computeSettlementOutcome } from "@/lib/billing";
import {
  accountReceivableSchema,
  accountReceivableUpdateSchema,
  settleAccountReceivableSchema,
  type AccountReceivableFormState,
} from "@/schemas/accounts-receivable";
import {
  cancelAccountReceivable,
  createAccountReceivable,
  getAccountReceivableById,
  settleAccountReceivable,
  updateAccountReceivable,
} from "@/server/dal/accounts-receivable";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { getClientById } from "@/server/dal/clients";
import { getCompanyFinanceSettings } from "@/server/dal/company-finance-settings";
import { requireCompanyContext } from "@/server/dal/context";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { getIssuerServiceProfileById } from "@/server/dal/issuer-service-profiles";
import { db } from "@/server/db";
import { recordManualReceivableBankTransaction } from "@/server/finance/manual-settlement-bank-tx";
import { cancelLinkedInterBoletoForAccount } from "@/server/inter/boleto";

export async function createAccountReceivableAction(
  input: unknown,
): Promise<AccountReceivableFormState> {
  const parsed = accountReceivableSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const data = parsed.data;
    const [client, profile, bankAccounts, financeSettings, incomeCategories] =
      await Promise.all([
        getClientById(data.clientId),
        data.issuerServiceProfileId
          ? getIssuerServiceProfileById(data.issuerServiceProfileId)
          : Promise.resolve(null),
        listBankAccountOptions(),
        getCompanyFinanceSettings(),
        listFinancialCategoryOptions("income"),
      ]);

    if (!client) {
      return { errors: { clientId: ["Cliente não encontrado"] } };
    }

    const defaultBankId =
      bankAccounts.find((b) => b.isDefault)?.id ??
      (bankAccounts.length === 1 ? bankAccounts[0]?.id : undefined);
    const defaultCategoryId =
      financeSettings.defaultRevenueCategoryId ??
      incomeCategories.find((c) => c.systemRole === "default_service_revenue")?.id;

    const resolvedIssuerId = data.issuerId ?? client.defaultIssuerId ?? null;
    const resolvedBankAccountId =
      data.bankAccountId ?? client.defaultBankAccountId ?? defaultBankId ?? null;
    const resolvedCategoryId =
      data.categoryId ?? profile?.defaultCategoryId ?? defaultCategoryId ?? null;
    const resolvedPaymentMethod =
      data.paymentMethod ??
      (client.defaultPaymentMethod as typeof data.paymentMethod | null) ??
      null;

    const schedule = buildInstallmentSchedule({
      totalAmount: data.amount,
      installments: data.installments,
      mode: data.installmentAmountMode,
      firstCompetenceDate: data.competenceDate,
      firstDueDate: data.dueDate,
      baseDescription: data.description,
    });

    const discountPerInstallment =
      data.installments > 1 && data.installmentAmountMode === "split_total"
        ? Number((data.unconditionalDiscount / data.installments).toFixed(2))
        : data.unconditionalDiscount;

    const createdRows = await db.transaction(async (tx) => {
      const results = [];
      for (const item of schedule) {
        const row = await createAccountReceivable(
          {
            clientId: data.clientId,
            contractId: data.contractId ?? null,
            origin: "manual",
            installmentNumber: item.installmentNumber,
            installmentTotal: item.installmentTotal,
            description: item.description,
            amount: item.amountNumber,
            competenceDate: item.competenceDate,
            issueDate: data.issueDate,
            dueDate: item.dueDate,
            issuerId: resolvedIssuerId,
            issuerServiceProfileId: data.issuerServiceProfileId ?? null,
            bankAccountId: resolvedBankAccountId,
            categoryId: resolvedCategoryId,
            costCenterId: data.costCenterId ?? null,
            paymentMethod: resolvedPaymentMethod,
            unconditionalDiscount: Math.min(discountPerInstallment, item.amountNumber),
            notes: data.notes ?? null,
          },
          tx,
        );
        results.push(row);
      }
      return results;
    });

    revalidatePath("/accounts-receivable");
    revalidatePath("/clients");
    revalidatePath(`/clients/${data.clientId}`);

    return {
      success: true,
      accountReceivableId: createdRows[0]?.id,
      createdIds: createdRows.map((row) => row.id),
    };
  } catch (error) {
    if (error instanceof Error && error.message === "client-not-found") {
      return { errors: { clientId: ["Cliente não encontrado"] } };
    }

    if (error instanceof Error && error.message === "contract-not-found") {
      return { errors: { contractId: ["Contrato não encontrado"] } };
    }

    throw error;
  }
}

export async function updateAccountReceivableAction(
  accountReceivableId: string,
  input: unknown,
): Promise<AccountReceivableFormState> {
  const parsed = accountReceivableUpdateSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const row = await updateAccountReceivable(accountReceivableId, parsed.data);

  if (!row) {
    return {
      errors: { form: ["Título não encontrado ou não pode ser editado"] },
    };
  }

  revalidatePath("/accounts-receivable");
  revalidatePath(`/accounts-receivable/${accountReceivableId}`);
  revalidatePath("/clients");
  revalidatePath(`/clients/${row.clientId}`);

  return { success: true, accountReceivableId: row.id };
}

export async function settleAccountReceivableAction(
  accountReceivableId: string,
  input: unknown,
): Promise<AccountReceivableFormState> {
  const parsed = settleAccountReceivableSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const ctx = await requireCompanyContext();
  const before = await getAccountReceivableById(accountReceivableId);

  if (!before || before.status === "paid" || before.status === "canceled") {
    return {
      errors: { form: ["Título não encontrado ou já quitado/cancelado"] },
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
    const settled = await settleAccountReceivable(accountReceivableId, parsed.data, tx);
    if (!settled) return null;

    const targetBankAccountId = parsed.data.bankAccountId ?? before.bankAccountId;
    if (targetBankAccountId && outcome.receivedNow > 0) {
      await recordManualReceivableBankTransaction({
        companyId: ctx.companyId,
        bankAccountId: targetBankAccountId,
        accountReceivableId: settled.id,
        description: settled.description,
        nossoNumero: settled.nossoNumero,
        categoryId: settled.categoryId,
        costCenterId: settled.costCenterId,
        paymentDate: parsed.data.paymentDate,
        receivedNow: outcome.receivedNow,
        interestNow: parsed.data.interestAmount,
        fineNow: parsed.data.fineAmount,
        userId: ctx.userId,
        tx,
      });
    }

    return settled;
  });

  if (!row) {
    return {
      errors: { form: ["Título não encontrado ou já quitado/cancelado"] },
    };
  }

  revalidatePath("/accounts-receivable");
  revalidatePath(`/accounts-receivable/${accountReceivableId}`);
  revalidatePath("/banking");
  revalidatePath("/dashboard");
  revalidatePath("/clients");
  revalidatePath(`/clients/${row.clientId}`);

  return { success: true, accountReceivableId: row.id };
}

export const markAccountReceivableAsPaidAction = settleAccountReceivableAction;

export async function cancelAccountReceivableAction(
  accountReceivableId: string,
): Promise<AccountReceivableFormState> {
  const ctx = await requireCompanyContext();
  const existing = await getAccountReceivableById(accountReceivableId);

  if (!existing) {
    return {
      errors: { form: ["Título não encontrado"] },
    };
  }

  if (existing.boletoExternalId || existing.boletoGeneratedAt) {
    const boletoCancel = await cancelLinkedInterBoletoForAccount(
      ctx.companyId,
      accountReceivableId,
    );
    if (!boletoCancel.cleared && boletoCancel.notice) {
      return {
        errors: { form: [boletoCancel.notice] },
      };
    }
  }

  const row = await cancelAccountReceivable(accountReceivableId);

  if (!row) {
    return {
      errors: { form: ["Título não pode ser cancelado"] },
    };
  }

  revalidatePath("/accounts-receivable");
  revalidatePath(`/accounts-receivable/${accountReceivableId}`);
  revalidatePath("/clients");
  revalidatePath(`/clients/${row.clientId}`);

  return { success: true, accountReceivableId: row.id };
}
