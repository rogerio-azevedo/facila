import "server-only";

import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";

import { insertBankTransactionForCompany } from "@/server/dal/bank-transactions";
import type { DbTransaction } from "@/server/db";
import { companyFinanceSettings, financialCategories } from "@/server/db/schema";

/**
 * Registra lançamentos conciliados no extrato bancário ao dar baixa manual
 * em Contas a Receber (separando principal e juros/multa).
 */
export async function recordManualReceivableBankTransaction(params: {
  companyId: string;
  bankAccountId: string;
  accountReceivableId: string;
  description: string;
  nossoNumero?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
  paymentDate: Date;
  receivedNow: number;
  interestNow: number;
  fineNow: number;
  userId: string;
  tx: DbTransaction;
}): Promise<void> {
  const accessories = Math.round((params.interestNow + params.fineNow) * 100) / 100;
  const principal = Math.max(0, Math.round((params.receivedNow - accessories) * 100) / 100);
  const batchId = `manual-cr:${crypto.randomUUID()}`;

  const [settings] = await params.tx
    .select()
    .from(companyFinanceSettings)
    .where(eq(companyFinanceSettings.companyId, params.companyId))
    .limit(1);

  if (principal > 0) {
    const revenueCategoryId =
      params.categoryId ??
      settings?.defaultRevenueCategoryId ??
      (
        await params.tx
          .select({ id: financialCategories.id })
          .from(financialCategories)
          .where(
            and(
              eq(financialCategories.companyId, params.companyId),
              eq(financialCategories.systemRole, "default_service_revenue"),
            ),
          )
          .limit(1)
      )[0]?.id ??
      null;

    await insertBankTransactionForCompany(
      {
        companyId: params.companyId,
        bankAccountId: params.bankAccountId,
        postedAt: params.paymentDate,
        amount: principal,
        description: `Recebimento - ${params.description}`,
        documentNumber: params.nossoNumero ?? null,
        source: "manual",
        importBatchId: batchId,
        status: "matched",
        matchedAccountReceivableId: params.accountReceivableId,
        categoryId: revenueCategoryId,
        costCenterId: params.costCenterId ?? null,
        matchedAt: new Date(),
        matchedByUserId: params.userId,
      },
      params.tx,
    );
  }

  if (accessories > 0) {
    const interestCategoryId =
      settings?.defaultInterestCategoryId ??
      (
        await params.tx
          .select({ id: financialCategories.id })
          .from(financialCategories)
          .where(
            and(
              eq(financialCategories.companyId, params.companyId),
              eq(financialCategories.systemRole, "default_interest_income"),
            ),
          )
          .limit(1)
      )[0]?.id ??
      null;

    await insertBankTransactionForCompany(
      {
        companyId: params.companyId,
        bankAccountId: params.bankAccountId,
        postedAt: params.paymentDate,
        amount: accessories,
        description: `Juros/multa - ${params.description}`,
        documentNumber: params.nossoNumero ?? null,
        source: "manual",
        importBatchId: `${batchId}:accessory`,
        status: "matched",
        categoryId: interestCategoryId,
        costCenterId: params.costCenterId ?? null,
        matchedAt: new Date(),
        matchedByUserId: params.userId,
      },
      params.tx,
    );
  }
}

/**
 * Registra lançamento conciliado de saída (negativo) no extrato bancário ao dar
 * baixa manual em Contas a Pagar.
 */
export async function recordManualPayableBankTransaction(params: {
  companyId: string;
  bankAccountId: string;
  accountPayableId: string;
  description: string;
  documentNumber?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
  paymentDate: Date;
  paidNow: number;
  userId: string;
  tx: DbTransaction;
}): Promise<void> {
  if (params.paidNow <= 0) return;

  await insertBankTransactionForCompany(
    {
      companyId: params.companyId,
      bankAccountId: params.bankAccountId,
      postedAt: params.paymentDate,
      amount: -Math.abs(params.paidNow),
      description: `Pagamento - ${params.description}`,
      documentNumber: params.documentNumber ?? null,
      source: "manual",
      importBatchId: `manual-cp:${crypto.randomUUID()}`,
      status: "matched",
      matchedAccountPayableId: params.accountPayableId,
      categoryId: params.categoryId ?? null,
      costCenterId: params.costCenterId ?? null,
      matchedAt: new Date(),
      matchedByUserId: params.userId,
    },
    params.tx,
  );
}
