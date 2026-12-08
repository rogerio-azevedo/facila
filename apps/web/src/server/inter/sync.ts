import "server-only";

import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";

import {
  computeInterStatementWindow,
  findMatchingSyntheticSettlementForStatementEntry,
  getTodayYmdBrazil,
  resolveEffectiveStatementCutoffYmd,
  shiftYmdDays,
} from "@/lib/inter-helpers";
import { getBankAccountStatementSyncStartDateForCompanyInternal } from "@/server/dal/bank-accounts";
import {
  computeStatementFingerprint,
  getOpeningBalanceTransactionForCompanyInternal,
  listUnlinkedInterSettlementTransactionsInWindowForCompany,
  updateBankTransactionInternal,
} from "@/server/dal/bank-transactions";
import { ingestStatementWithRules } from "@/server/banking/reconciliation";
import { db } from "@/server/db";
import { accountsReceivable, bankAccounts, clients } from "@/server/db/schema";
import {
  getInterBalance,
  getInterStatement,
  listInterCharges,
  type InterChargeListItem,
  type InterChargeSituation,
} from "./client";
import { listConfiguredInterAccounts } from "./credentials";
import { settleInterCharge } from "./settlement";

export type InterSyncSummary = {
  days: number;
  bankAccountsProcessed: number;
  consulted: number;
  settled: number;
  alreadyPaid: number;
  notFound: number;
  skipped: number;
  errors: number;
  errorMessages: string[];
};

function formatYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function syncInterPaidCharges(params?: {
  companyId?: string;
  bankAccountId?: string;
  days?: number;
}): Promise<InterSyncSummary> {
  const days = params?.days && params.days > 0 ? Math.min(params.days, 90) : 7;
  const todayBrazilYmd = getTodayYmdBrazil();
  const dataInicialYmd = shiftYmdDays(todayBrazilYmd, -days);
  // +1 dia protege contra divergências de fuso horário (UTC vs Brasília) no fim do dia
  const dataFinalYmd = shiftYmdDays(todayBrazilYmd, 1);

  const summary: InterSyncSummary = {
    days,
    bankAccountsProcessed: 0,
    consulted: 0,
    settled: 0,
    alreadyPaid: 0,
    notFound: 0,
    skipped: 0,
    errors: 0,
    errorMessages: [],
  };

  const accounts = await listConfiguredInterAccounts({
    companyId: params?.companyId,
    bankAccountId: params?.bankAccountId,
  });

  const situations: InterChargeSituation[] = ["RECEBIDO", "MARCADO_RECEBIDO"];

  for (const account of accounts) {
    summary.bankAccountsProcessed += 1;
    const seen = new Set<string>();

    for (const situacao of situations) {
      let charges: InterChargeListItem[] = [];
      try {
        charges = await listInterCharges(
          account.id,
          {
            dataInicial: dataInicialYmd,
            dataFinal: dataFinalYmd,
            filtrarDataPor: "PAGAMENTO",
            situacao,
          },
          account.companyId,
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        summary.errors += 1;
        summary.errorMessages.push(`${account.name}: ${msg}`);
        continue;
      }

      for (const charge of charges) {
        const codigo = charge.codigoSolicitacao?.trim();
        const nosso = charge.nossoNumero?.trim();
        if (!codigo && !nosso) continue;

        const dedupeKey = codigo || nosso!;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        summary.consulted += 1;

        try {
          const result = await settleInterCharge({
            companyId: account.companyId,
            bankAccountId: account.id,
            source: "inter_sync",
            codigoSolicitacao: codigo,
            situacao: charge.situacao ?? situacao,
            paymentDateYmd: charge.dataSituacao,
            receivedAmount: charge.valorTotalRecebido,
            nossoNumero: nosso,
            paymentMethod: charge.paymentMethod,
          });

          if (result === "settled") summary.settled += 1;
          else if (result === "already_paid") summary.alreadyPaid += 1;
          else if (result === "not_found") summary.notFound += 1;
          else summary.skipped += 1;
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          summary.errors += 1;
          summary.errorMessages.push(`${account.name}/${dedupeKey}: ${msg}`);
        }
      }
    }

    await db
      .update(bankAccounts)
      .set({ interLastSyncAt: new Date(), updatedAt: new Date() })
      .where(eq(bankAccounts.id, account.id));
  }

  return summary;
}

export async function syncInterStatementAndBalance(params: {
  companyId: string;
  bankAccountId: string;
  days?: number;
}) {
  const [configuredCutoffYmd, openingBalanceTx] = await Promise.all([
    getBankAccountStatementSyncStartDateForCompanyInternal(
      params.companyId,
      params.bankAccountId,
    ),
    getOpeningBalanceTransactionForCompanyInternal(params.companyId, params.bankAccountId),
  ]);

  const effectiveCutoffYmd = resolveEffectiveStatementCutoffYmd({
    statementSyncStartDateYmd: configuredCutoffYmd,
    openingBalanceDateYmd: openingBalanceTx ? formatYmd(openingBalanceTx.postedAt) : null,
  });

  const statementWindow = computeInterStatementWindow({
    todayBrazilYmd: getTodayYmdBrazil(),
    days: params.days,
    cutoffYmd: effectiveCutoffYmd,
  });

  const [balance, transactions] = await Promise.all([
    getInterBalance(params.bankAccountId, params.companyId),
    statementWindow.skippedWholeWindow
      ? Promise.resolve([])
      : getInterStatement(
          params.bankAccountId,
          statementWindow.dataInicio,
          statementWindow.dataFim,
          params.companyId,
        ),
  ]);

  const entries: Array<{
    postedAt: Date;
    postedAtYmd: string;
    amount: number;
    description: string;
    externalFitId: string;
    fingerprintHash: string;
  }> = [];
  let skippedBeforeCutoff = 0;

  for (const tx of transactions) {
    const postedAtYmd = (tx.dataEntrada ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(postedAtYmd)) continue;

    if (effectiveCutoffYmd && postedAtYmd < effectiveCutoffYmd) {
      skippedBeforeCutoff += 1;
      continue;
    }

    const rawValue = Math.abs(Number(tx.valor ?? 0));
    if (!Number.isFinite(rawValue) || rawValue === 0) continue;

    const isDebit = String(tx.tipoOperacao ?? "").toUpperCase() === "D";
    const signed = isDebit ? -rawValue : rawValue;
    const description =
      [tx.titulo, tx.descricao].filter(Boolean).join(" — ").trim() || "Lançamento Inter";
    const externalFitId =
      tx.idTransacao?.trim() ||
      `inter-stmt:${createHash("sha1")
        .update(`${postedAtYmd}|${signed.toFixed(2)}|${description}`)
        .digest("hex")
        .slice(0, 24)}`;

    entries.push({
      postedAt: new Date(`${postedAtYmd}T00:00:00.000Z`),
      postedAtYmd,
      amount: signed,
      description,
      externalFitId,
      fingerprintHash: computeStatementFingerprint({
        postedAtYmd,
        amount: signed,
        description,
      }),
    });
  }

  // Evita duplicar lançamentos de crédito que já foram baixados automaticamente
  // via webhook ou sync de liquidações (inter_webhook / inter_sync).
  let filteredEntries = entries;
  let dedupedAgainstSettlements = 0;

  const creditEntries = entries.filter((entry) => entry.amount > 0);
  if (creditEntries.length > 0) {
    let minYmd = creditEntries[0]!.postedAtYmd;
    let maxYmd = creditEntries[0]!.postedAtYmd;
    for (const entry of creditEntries) {
      if (entry.postedAtYmd < minYmd) minYmd = entry.postedAtYmd;
      if (entry.postedAtYmd > maxYmd) maxYmd = entry.postedAtYmd;
    }

    const syntheticRows = await listUnlinkedInterSettlementTransactionsInWindowForCompany({
      companyId: params.companyId,
      bankAccountId: params.bankAccountId,
      from: new Date(`${shiftYmdDays(minYmd, -5)}T00:00:00.000Z`),
      to: new Date(`${shiftYmdDays(maxYmd, 5)}T00:00:00.000Z`),
    });

    if (syntheticRows.length > 0) {
      const arIds = [
        ...new Set(
          syntheticRows
            .map((row) => row.matchedAccountReceivableId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      const arMetaRows =
        arIds.length > 0
          ? await db
              .select({
                id: accountsReceivable.id,
                paidAmount: accountsReceivable.paidAmount,
                nossoNumero: accountsReceivable.nossoNumero,
                pixTxid: accountsReceivable.pixTxid,
                clientName: clients.name,
              })
              .from(accountsReceivable)
              .leftJoin(clients, eq(accountsReceivable.clientId, clients.id))
              .where(
                and(
                  eq(accountsReceivable.companyId, params.companyId),
                  inArray(accountsReceivable.id, arIds),
                ),
              )
          : [];

      const arMetaById = new Map(arMetaRows.map((row) => [row.id, row] as const));

      const syntheticTargets = syntheticRows.map((row) => {
        const meta = row.matchedAccountReceivableId
          ? arMetaById.get(row.matchedAccountReceivableId)
          : undefined;
        return {
          id: row.id,
          paymentDateYmd: row.postedAt.toISOString().slice(0, 10),
          receivedAmount: Number(meta?.paidAmount ?? row.amount),
          clientName: meta?.clientName ?? null,
          nossoNumero: meta?.nossoNumero ?? null,
          pixTxid: meta?.pixTxid ?? null,
        };
      });

      const claimedSyntheticIds = new Set<string>();
      const keptEntries: typeof entries = [];

      for (const entry of entries) {
        if (entry.amount <= 0) {
          keptEntries.push(entry);
          continue;
        }

        const availableTargets = syntheticTargets.filter(
          (target) => !claimedSyntheticIds.has(target.id),
        );
        const matchedSynthetic = findMatchingSyntheticSettlementForStatementEntry(
          entry,
          availableTargets,
        );

        if (matchedSynthetic) {
          claimedSyntheticIds.add(matchedSynthetic.id);
          dedupedAgainstSettlements += 1;
          await updateBankTransactionInternal({
            companyId: params.companyId,
            transactionId: matchedSynthetic.id,
            values: { fingerprintHash: entry.fingerprintHash },
          });
          continue;
        }

        keptEntries.push(entry);
      }

      filteredEntries = keptEntries;
    }
  }

  const ingestResult = await ingestStatementWithRules({
    companyId: params.companyId,
    bankAccountId: params.bankAccountId,
    source: "inter_statement_api",
    entries: filteredEntries,
  });

  await db
    .update(bankAccounts)
    .set({
      interLastSyncAt: new Date(),
      interLastBalance: Number(balance.disponivel ?? 0).toFixed(2),
      interLastBalanceAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(bankAccounts.id, params.bankAccountId));

  return {
    balance: Number(balance.disponivel ?? 0),
    fetchedTransactions: transactions.length,
    effectiveCutoffYmd,
    skippedBeforeCutoff,
    ...ingestResult,
    skippedDuplicates: ingestResult.skippedDuplicates + dedupedAgainstSettlements,
  };
}
