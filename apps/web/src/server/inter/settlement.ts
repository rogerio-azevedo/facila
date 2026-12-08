import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import {
  computeReceivableNetBoletoAmount,
  findMatchingStatementTransactionForInterSettlement,
  INTER_PAID_STATUSES,
  normalizePaymentDateYmd,
  parseInterAmount,
  shiftYmdDays,
} from "@/lib/inter-helpers";
import {
  findBankTransactionByExternalFitIdForCompany,
  findMatchedBankTransactionByReceivableIdForCompany,
  insertBankTransactionForCompany,
  listUnmatchedStatementTransactionsInWindowForCompany,
  updateBankTransactionInternal,
} from "@/server/dal/bank-transactions";
import { db } from "@/server/db";
import {
  accountsReceivable,
  clients,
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
  receivedAmount?: number | string | null;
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

  let matchedRow = codigoSolicitacao
    ? (
        await db
          .select({
            receivable: accountsReceivable,
            clientName: clients.name,
          })
          .from(accountsReceivable)
          .leftJoin(clients, eq(accountsReceivable.clientId, clients.id))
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

  if (!matchedRow && nossoNumero) {
    matchedRow = (
      await db
        .select({
          receivable: accountsReceivable,
          clientName: clients.name,
        })
        .from(accountsReceivable)
        .leftJoin(clients, eq(accountsReceivable.clientId, clients.id))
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

  const receivable = matchedRow?.receivable;
  if (!receivable) {
    return "not_found";
  }

  if (receivable.status === "paid") {
    return "already_paid";
  }

  const clientName = matchedRow?.clientName ?? null;
  const paymentDateYmd = normalizePaymentDateYmd(input.paymentDateYmd);
  const paymentDate = new Date(`${paymentDateYmd}T00:00:00.000Z`);
  const expectedNetAmount = computeReceivableNetBoletoAmount({
    amount: receivable.amount,
    unconditionalDiscount: receivable.unconditionalDiscount,
    withheldTotal: receivable.withheldTotal,
  });

  const parsedReceived = parseInterAmount(input.receivedAmount);
  const receivedAmount =
    parsedReceived !== undefined && parsedReceived > 0
      ? Number(parsedReceived.toFixed(2))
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

    const [existingByFit, existingByReceivable] = await Promise.all([
      findBankTransactionByExternalFitIdForCompany(
        input.companyId,
        input.bankAccountId,
        fitPrefix,
        tx,
      ),
      findMatchedBankTransactionByReceivableIdForCompany(
        input.companyId,
        input.bankAccountId,
        receivable.id,
        tx,
      ),
    ]);

    const existingMain = existingByFit ?? existingByReceivable;
    let reconciledStatementTxId: string | null = null;

    if (!existingMain && principalAmount > 0) {
      const windowFrom = new Date(`${shiftYmdDays(paymentDateYmd, -5)}T00:00:00.000Z`);
      const windowTo = new Date(`${shiftYmdDays(paymentDateYmd, 5)}T00:00:00.000Z`);
      const unmatchedRows = await listUnmatchedStatementTransactionsInWindowForCompany(
        {
          companyId: input.companyId,
          bankAccountId: input.bankAccountId,
          from: windowFrom,
          to: windowTo,
        },
        tx,
      );

      const matchedStmtTx = findMatchingStatementTransactionForInterSettlement(
        unmatchedRows.map((row) => ({
          id: row.id,
          postedAtYmd: row.postedAt.toISOString().slice(0, 10),
          amount: Number(row.amount),
          description: row.description,
          documentNumber: row.documentNumber,
        })),
        {
          paymentDateYmd,
          receivedAmount,
          clientName,
          nossoNumero: receivable.nossoNumero,
          pixTxid: receivable.pixTxid,
        },
      );

      if (matchedStmtTx) {
        reconciledStatementTxId = matchedStmtTx.id;
        await updateBankTransactionInternal(
          {
            companyId: input.companyId,
            transactionId: matchedStmtTx.id,
            values: {
              status: "matched",
              amount: principalAmount.toFixed(2),
              matchedAccountReceivableId: receivable.id,
              categoryId: revenueCategoryId,
              costCenterId: receivable.costCenterId,
              matchedAt: new Date(),
            },
          },
          tx,
        );
      } else {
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
    }

    if (accessoryAmount > 0 && !existingMain) {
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
            importBatchId: reconciledStatementTxId
              ? `reconcile-accessory:${reconciledStatementTxId}`
              : `${batchId}-accessory`,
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
