import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import {
  computeReceivableNetBoletoAmount,
  INTER_PAID_STATUSES,
  normalizePaymentDateYmd,
} from "@/lib/inter-helpers";
import {
  findBankTransactionByExternalFitIdForCompany,
  insertBankTransactionForCompany,
} from "@/server/dal/bank-transactions";
import { db } from "@/server/db";
import {
  accountsReceivable,
  companyFinanceSettings,
  financialCategories,
} from "@/server/db/schema";

export type InterSettlementInput = {
  companyId: string;
  bankAccountId: string;
  source: "inter_webhook" | "inter_sync";
  codigoSolicitacao?: string;
  situacao?: string;
  paymentDateYmd?: string;
  receivedAmount?: number;
  nossoNumero?: string;
  paymentMethod?: "boleto" | "pix";
};

export type InterSettlementResult = "settled" | "already_paid" | "not_found" | "skipped";

export async function settleInterCharge(
  input: InterSettlementInput,
): Promise<InterSettlementResult> {
  const situacao = input.situacao?.trim().toUpperCase() ?? "";
  if (!INTER_PAID_STATUSES.has(situacao)) {
    return "skipped";
  }

  const codigoSolicitacao = input.codigoSolicitacao?.trim();
  const nossoNumero = input.nossoNumero?.trim();

  let receivable = codigoSolicitacao
    ? (
        await db
          .select()
          .from(accountsReceivable)
          .where(
            and(
              eq(accountsReceivable.companyId, input.companyId),
              eq(accountsReceivable.bankAccountId, input.bankAccountId),
              eq(accountsReceivable.boletoExternalId, codigoSolicitacao),
              isNull(accountsReceivable.archivedAt),
            ),
          )
          .limit(1)
      )[0]
    : undefined;

  if (!receivable && nossoNumero) {
    receivable = (
      await db
        .select()
        .from(accountsReceivable)
        .where(
          and(
            eq(accountsReceivable.companyId, input.companyId),
            eq(accountsReceivable.bankAccountId, input.bankAccountId),
            eq(accountsReceivable.nossoNumero, nossoNumero),
            isNull(accountsReceivable.archivedAt),
          ),
        )
        .limit(1)
    )[0];
  }

  if (!receivable) {
    return "not_found";
  }

  if (receivable.status === "paid") {
    return "already_paid";
  }

  const paymentDateYmd = normalizePaymentDateYmd(input.paymentDateYmd);
  const paymentDate = new Date(`${paymentDateYmd}T00:00:00.000Z`);
  const expectedNetAmount = computeReceivableNetBoletoAmount({
    amount: receivable.amount,
    unconditionalDiscount: receivable.unconditionalDiscount,
    withheldTotal: receivable.withheldTotal,
  });

  const receivedAmount =
    input.receivedAmount && input.receivedAmount > 0
      ? Number(input.receivedAmount.toFixed(2))
      : expectedNetAmount;

  const accessoryAmount = Math.max(
    0,
    Math.round((receivedAmount - expectedNetAmount) * 100) / 100,
  );
  const principalAmount = Math.min(expectedNetAmount, receivedAmount);
  const batchId = codigoSolicitacao || receivable.boletoExternalId || receivable.id;
  const fitPrefix = `inter-settlement:${batchId}`;

  await db.transaction(async (tx) => {
    await tx
      .update(accountsReceivable)
      .set({
        status: "paid",
        paidAmount: receivedAmount.toFixed(2),
        interestAmount: accessoryAmount.toFixed(2),
        paymentDate,
        paymentMethod: input.paymentMethod ?? "boleto",
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, receivable.id));

    const [settings] = await tx
      .select()
      .from(companyFinanceSettings)
      .where(eq(companyFinanceSettings.companyId, input.companyId))
      .limit(1);

    const revenueCategoryId =
      receivable.categoryId ??
      settings?.defaultRevenueCategoryId ??
      (
        await tx
          .select({ id: financialCategories.id })
          .from(financialCategories)
          .where(
            and(
              eq(financialCategories.companyId, input.companyId),
              eq(financialCategories.systemRole, "default_service_revenue"),
            ),
          )
          .limit(1)
      )[0]?.id ??
      null;

    const existingMain = await findBankTransactionByExternalFitIdForCompany(
      input.companyId,
      input.bankAccountId,
      fitPrefix,
      tx,
    );

    if (!existingMain && principalAmount > 0) {
      await insertBankTransactionForCompany(
        {
          companyId: input.companyId,
          bankAccountId: input.bankAccountId,
          postedAt: paymentDate,
          amount: principalAmount,
          description: `Baixa boleto Inter - ${receivable.description}`,
          documentNumber: receivable.nossoNumero,
          externalFitId: fitPrefix,
          source: input.source,
          importBatchId: batchId,
          status: "matched",
          matchedAccountReceivableId: receivable.id,
          categoryId: revenueCategoryId,
          costCenterId: receivable.costCenterId,
          matchedAt: new Date(),
        },
        tx,
      );
    }

    if (accessoryAmount > 0) {
      const accessoryFitId = `${fitPrefix}:accessory`;
      const existingAccessory = await findBankTransactionByExternalFitIdForCompany(
        input.companyId,
        input.bankAccountId,
        accessoryFitId,
        tx,
      );

      if (!existingAccessory) {
        const interestCategoryId =
          settings?.defaultInterestCategoryId ??
          (
            await tx
              .select({ id: financialCategories.id })
              .from(financialCategories)
              .where(
                and(
                  eq(financialCategories.companyId, input.companyId),
                  eq(financialCategories.systemRole, "default_interest_income"),
                ),
              )
              .limit(1)
          )[0]?.id ??
          null;

        await insertBankTransactionForCompany(
          {
            companyId: input.companyId,
            bankAccountId: input.bankAccountId,
            postedAt: paymentDate,
            amount: accessoryAmount,
            description: `Juros/multa Inter - ${receivable.description}`,
            documentNumber: receivable.nossoNumero,
            externalFitId: accessoryFitId,
            source: input.source,
            importBatchId: `${batchId}-accessory`,
            status: "matched",
            categoryId: interestCategoryId,
            costCenterId: receivable.costCenterId,
            matchedAt: new Date(),
          },
          tx,
        );
      }
    }
  });

  return "settled";
}
