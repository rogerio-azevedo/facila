import "server-only";

import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";

import { computeStatementFingerprint } from "@/server/dal/bank-transactions";
import { ingestStatementWithRules } from "@/server/banking/reconciliation";
import { db } from "@/server/db";
import { bankAccounts } from "@/server/db/schema";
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
  const dataFinal = new Date();
  const dataInicial = new Date(dataFinal);
  dataInicial.setDate(dataInicial.getDate() - days);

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
            dataInicial: formatYmd(dataInicial),
            dataFinal: formatYmd(dataFinal),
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
  const days = params.days && params.days > 0 ? Math.min(params.days, 90) : 15;
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - days);

  const [balance, transactions] = await Promise.all([
    getInterBalance(params.bankAccountId, params.companyId),
    getInterStatement(
      params.bankAccountId,
      formatYmd(start),
      formatYmd(end),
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

  for (const tx of transactions) {
    const postedAtYmd = (tx.dataEntrada ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(postedAtYmd)) continue;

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

  const ingestResult = await ingestStatementWithRules({
    companyId: params.companyId,
    bankAccountId: params.bankAccountId,
    source: "inter_statement_api",
    entries,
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
    ...ingestResult,
  };
}
