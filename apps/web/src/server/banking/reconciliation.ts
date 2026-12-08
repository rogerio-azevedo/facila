import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { computeReceivableNetBoletoAmount } from "@/lib/inter-helpers";
import {
  suggestReconciliationForTransaction,
  type OpenPayableCandidate,
  type OpenReceivableCandidate,
  type ReconciliationRuleCandidate,
  type ReconciliationSuggestion,
} from "@/lib/reconciliation-matcher";
import type {
  BankTransactionSource,
  BankTransactionStatus,
  MatchBankTransactionInput,
} from "@/schemas/bank-transactions";
import { listActiveReconciliationRulesForCompanyInternal } from "@/server/dal/bank-reconciliation-rules";
import {
  deleteSyntheticAccessoryTransactionsForCompany,
  getOpeningBalanceTransaction,
  ingestBankStatementEntriesForCompany,
  insertBankTransactionForCompany,
  listBankTransactionsFiltered,
  updateBankTransactionInternal,
} from "@/server/dal/bank-transactions";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  accountsPayable,
  accountsReceivable,
  bankTransactions,
  clients,
  companyFinanceSettings,
  financialCategories,
  suppliers,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type BankStatementRowDTO = {
  id: string;
  bankAccountId: string;
  postedAtYmd: string;
  amount: number;
  description: string;
  documentNumber: string | null;
  source: BankTransactionSource;
  status: BankTransactionStatus;
  categoryId: string | null;
  costCenterId: string | null;
  matchedAccountReceivableId: string | null;
  matchedAccountPayableId: string | null;
  transferPairTransactionId: string | null;
  matchedLabel: string | null;
  notes: string | null;
  suggestion: ReconciliationSuggestion | null;
};

export type OpenReceivableSelectItem = {
  id: string;
  clientName: string;
  description: string;
  dueDateYmd: string;
  netAmount: number;
  remainingAmount: number;
  nossoNumero: string | null;
  categoryId: string | null;
  costCenterId: string | null;
};

export type OpenPayableSelectItem = {
  id: string;
  supplierName: string | null;
  description: string;
  dueDateYmd: string;
  remainingAmount: number;
  documentNumber: string | null;
  categoryId: string | null;
  costCenterId: string | null;
};

export type BankStatementWorkspaceData = {
  transactions: BankStatementRowDTO[];
  openReceivables: OpenReceivableSelectItem[];
  openPayables: OpenPayableSelectItem[];
  openingBalance: { amount: number; postedAtYmd: string } | null;
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseYmdDate(ymd?: string): Date | undefined {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined;
  return new Date(`${ymd}T00:00:00.000Z`);
}

/**
 * Ingestão de extrato (OFX ou API Inter) aplicando automaticamente regras ativas da empresa.
 */
export async function ingestStatementWithRules(params: {
  companyId: string;
  bankAccountId: string;
  source: BankTransactionSource;
  entries: Array<{
    postedAt: Date;
    postedAtYmd: string;
    amount: number;
    description: string;
    documentNumber?: string | null;
    externalFitId?: string | null;
    fingerprintHash?: string | null;
  }>;
  actorUserId?: string | null;
}) {
  const activeRules = await listActiveReconciliationRulesForCompanyInternal(
    params.companyId,
  );
  const candidates: ReconciliationRuleCandidate[] = activeRules.map((r) => ({
    id: r.id,
    bankAccountId: r.bankAccountId,
    matchText: r.matchText,
    direction: r.direction as "credit" | "debit",
    categoryId: r.categoryId,
    costCenterId: r.costCenterId,
    supplierId: r.supplierId,
    autoApply: r.autoApply,
    priority: r.priority,
  }));

  return ingestBankStatementEntriesForCompany({
    companyId: params.companyId,
    bankAccountId: params.bankAccountId,
    source: params.source,
    entries: params.entries,
    rules: candidates,
    actorUserId: params.actorUserId,
  });
}

/**
 * Carrega extrato filtrado de uma conta bancária com sugestões inteligentes em 1 clique
 * (títulos CR abertos pós-retenções, CP abertos e regras de conciliação).
 */
export async function getBankStatementWorkspaceData(params: {
  bankAccountId: string;
  status?: "all" | BankTransactionStatus;
  fromYmd?: string;
  toYmd?: string;
  q?: string;
}): Promise<BankStatementWorkspaceData> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:read")) {
    throw new ForbiddenError();
  }

  const statusFilter =
    params.status && params.status !== "all" ? params.status : undefined;

  const [txRows, openArRows, openApRows, activeRules, openingRow] = await Promise.all([
    listBankTransactionsFiltered({
      bankAccountId: params.bankAccountId,
      status: statusFilter,
      from: parseYmdDate(params.fromYmd),
      to: parseYmdDate(params.toYmd),
      q: params.q,
      limit: 250,
    }),
    db
      .select({
        id: accountsReceivable.id,
        clientName: clients.name,
        description: accountsReceivable.description,
        amount: accountsReceivable.amount,
        paidAmount: accountsReceivable.paidAmount,
        unconditionalDiscount: accountsReceivable.unconditionalDiscount,
        withheldTotal: accountsReceivable.withheldTotal,
        dueDate: accountsReceivable.dueDate,
        nossoNumero: accountsReceivable.nossoNumero,
        bankAccountId: accountsReceivable.bankAccountId,
        categoryId: accountsReceivable.categoryId,
        costCenterId: accountsReceivable.costCenterId,
      })
      .from(accountsReceivable)
      .innerJoin(clients, eq(clients.id, accountsReceivable.clientId))
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          inArray(accountsReceivable.status, ["pending", "partially_paid"]),
          isNull(accountsReceivable.archivedAt),
        ),
      )
      .orderBy(asc(accountsReceivable.dueDate))
      .limit(300),
    db
      .select({
        id: accountsPayable.id,
        supplierName: suppliers.name,
        description: accountsPayable.description,
        amount: accountsPayable.amount,
        paidAmount: accountsPayable.paidAmount,
        dueDate: accountsPayable.dueDate,
        documentNumber: accountsPayable.documentNumber,
        bankAccountId: accountsPayable.bankAccountId,
        categoryId: accountsPayable.categoryId,
        costCenterId: accountsPayable.costCenterId,
      })
      .from(accountsPayable)
      .leftJoin(suppliers, eq(suppliers.id, accountsPayable.supplierId))
      .where(
        and(
          eq(accountsPayable.companyId, ctx.companyId),
          inArray(accountsPayable.status, ["pending", "partially_paid"]),
          isNull(accountsPayable.archivedAt),
        ),
      )
      .orderBy(asc(accountsPayable.dueDate))
      .limit(300),
    listActiveReconciliationRulesForCompanyInternal(ctx.companyId),
    getOpeningBalanceTransaction(params.bankAccountId),
  ]);

  const openReceivables: OpenReceivableCandidate[] = openArRows.map((row) => {
    const netAmount = computeReceivableNetBoletoAmount({
      amount: row.amount,
      unconditionalDiscount: row.unconditionalDiscount,
      withheldTotal: row.withheldTotal,
    });
    const paid = Number(row.paidAmount ?? 0);
    const remainingAmount = Math.max(0, round2(netAmount - paid));
    return {
      id: row.id,
      clientName: row.clientName,
      description: row.description,
      netAmount,
      remainingAmount,
      dueDateYmd: toYmd(row.dueDate),
      nossoNumero: row.nossoNumero,
      bankAccountId: row.bankAccountId,
      categoryId: row.categoryId,
      costCenterId: row.costCenterId,
    };
  });

  const openPayables: OpenPayableCandidate[] = openApRows.map((row) => {
    const gross = Number(row.amount);
    const paid = Number(row.paidAmount ?? 0);
    const remainingAmount = Math.max(0, round2(gross - paid));
    return {
      id: row.id,
      supplierName: row.supplierName ?? null,
      description: row.description,
      remainingAmount,
      dueDateYmd: toYmd(row.dueDate),
      documentNumber: row.documentNumber,
      bankAccountId: row.bankAccountId,
      categoryId: row.categoryId,
      costCenterId: row.costCenterId,
    };
  });

  const ruleCandidates: ReconciliationRuleCandidate[] = activeRules.map((r) => ({
    id: r.id,
    bankAccountId: r.bankAccountId,
    matchText: r.matchText,
    direction: r.direction as "credit" | "debit",
    categoryId: r.categoryId,
    costCenterId: r.costCenterId,
    supplierId: r.supplierId,
    autoApply: r.autoApply,
    priority: r.priority,
  }));

  // Resolve labels para transações já vinculadas a CR/CP
  const matchedArIds = Array.from(
    new Set(
      txRows
        .map((t) => t.matchedAccountReceivableId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const matchedApIds = Array.from(
    new Set(
      txRows
        .map((t) => t.matchedAccountPayableId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const [matchedArLookup, matchedApLookup] = await Promise.all([
    matchedArIds.length > 0
      ? db
          .select({
            id: accountsReceivable.id,
            description: accountsReceivable.description,
            clientName: clients.name,
          })
          .from(accountsReceivable)
          .innerJoin(clients, eq(clients.id, accountsReceivable.clientId))
          .where(
            and(
              eq(accountsReceivable.companyId, ctx.companyId),
              inArray(accountsReceivable.id, matchedArIds),
            ),
          )
      : Promise.resolve([]),
    matchedApIds.length > 0
      ? db
          .select({
            id: accountsPayable.id,
            description: accountsPayable.description,
            supplierName: suppliers.name,
          })
          .from(accountsPayable)
          .leftJoin(suppliers, eq(suppliers.id, accountsPayable.supplierId))
          .where(
            and(
              eq(accountsPayable.companyId, ctx.companyId),
              inArray(accountsPayable.id, matchedApIds),
            ),
          )
      : Promise.resolve([]),
  ]);

  const arLabelMap = new Map(
    matchedArLookup.map((r) => [r.id, `CR: ${r.clientName} · ${r.description}`]),
  );
  const apLabelMap = new Map(
    matchedApLookup.map((p) => [
      p.id,
      `CP: ${p.supplierName ? `${p.supplierName} · ` : ""}${p.description}`,
    ]),
  );

  const transactions: BankStatementRowDTO[] = txRows.map((row) => {
    const amount = Number(row.amount);
    const postedAtYmd = toYmd(row.postedAt);
    const status = row.status as BankTransactionStatus;
    const suggestion =
      status === "unmatched"
        ? suggestReconciliationForTransaction({
            transaction: {
              bankAccountId: row.bankAccountId,
              postedAtYmd,
              amount,
              description: row.description,
              documentNumber: row.documentNumber,
            },
            openReceivables,
            openPayables,
            rules: ruleCandidates,
          })
        : null;

    let matchedLabel: string | null = null;
    if (row.matchedAccountReceivableId) {
      matchedLabel = arLabelMap.get(row.matchedAccountReceivableId) ?? "Título a receber";
    } else if (row.matchedAccountPayableId) {
      matchedLabel = apLabelMap.get(row.matchedAccountPayableId) ?? "Conta a pagar";
    } else if (row.transferPairTransactionId) {
      matchedLabel = "Transferência entre contas";
    }

    return {
      id: row.id,
      bankAccountId: row.bankAccountId,
      postedAtYmd,
      amount,
      description: row.description,
      documentNumber: row.documentNumber,
      source: row.source as BankTransactionSource,
      status,
      categoryId: row.categoryId,
      costCenterId: row.costCenterId,
      matchedAccountReceivableId: row.matchedAccountReceivableId,
      matchedAccountPayableId: row.matchedAccountPayableId,
      transferPairTransactionId: row.transferPairTransactionId,
      matchedLabel,
      notes: row.notes,
      suggestion,
    };
  });

  return {
    transactions,
    openReceivables: openReceivables.map((r) => ({
      id: r.id,
      clientName: r.clientName,
      description: r.description,
      dueDateYmd: r.dueDateYmd,
      netAmount: r.netAmount,
      remainingAmount: r.remainingAmount,
      nossoNumero: r.nossoNumero,
      categoryId: r.categoryId,
      costCenterId: r.costCenterId,
    })),
    openPayables: openPayables.map((p) => ({
      id: p.id,
      supplierName: p.supplierName,
      description: p.description,
      dueDateYmd: p.dueDateYmd,
      remainingAmount: p.remainingAmount,
      documentNumber: p.documentNumber,
      categoryId: p.categoryId,
      costCenterId: p.costCenterId,
    })),
    openingBalance: openingRow
      ? {
          amount: Number(openingRow.amount),
          postedAtYmd: toYmd(openingRow.postedAt),
        }
      : null,
  };
}

/**
 * Concilia um lançamento bancário pendente com um título a receber (baixando o CR),
 * uma conta a pagar (baixando o CP) ou diretamente por categoria DRE.
 */
export async function matchBankTransactionService(
  input: MatchBankTransactionInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    const [bankTx] = await tx
      .select()
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          eq(bankTransactions.id, input.transactionId),
        ),
      )
      .limit(1);

    if (!bankTx) {
      return { ok: false, error: "Lançamento bancário não encontrado." };
    }

    if (bankTx.status === "matched") {
      return {
        ok: false,
        error: "Este lançamento já está conciliado. Desfaça a conciliação primeiro.",
      };
    }

    const txAmount = Number(bankTx.amount);

    if (input.kind === "receivable" && input.accountReceivableId) {
      if (!can(ctx, "accounts-receivable:manage")) {
        throw new ForbiddenError();
      }
      if (txAmount <= 0) {
        return {
          ok: false,
          error: "Apenas lançamentos de entrada (crédito) podem ser vinculados a Contas a Receber.",
        };
      }

      const [ar] = await tx
        .select()
        .from(accountsReceivable)
        .where(
          and(
            eq(accountsReceivable.companyId, ctx.companyId),
            eq(accountsReceivable.id, input.accountReceivableId),
            isNull(accountsReceivable.archivedAt),
          ),
        )
        .limit(1);

      if (!ar || ar.status === "paid" || ar.status === "canceled") {
        return { ok: false, error: "Título a receber não está em aberto para conciliação." };
      }

      const expectedNet = computeReceivableNetBoletoAmount({
        amount: ar.amount,
        unconditionalDiscount: ar.unconditionalDiscount,
        withheldTotal: ar.withheldTotal,
      });
      const previousPaid = Number(ar.paidAmount ?? 0);
      const remainingBefore = Math.max(0, round2(expectedNet - previousPaid));
      const totalPaid = round2(previousPaid + txAmount);
      const isFullSettlement = txAmount >= remainingBefore - 0.05;
      const accessory = isFullSettlement
        ? Math.max(0, round2(txAmount - remainingBefore))
        : 0;
      const principalForBankTx = accessory > 0 ? round2(txAmount - accessory) : txAmount;

      const [settings] = await tx
        .select()
        .from(companyFinanceSettings)
        .where(eq(companyFinanceSettings.companyId, ctx.companyId))
        .limit(1);

      const resolvedCategoryId =
        input.categoryId ??
        ar.categoryId ??
        bankTx.categoryId ??
        settings?.defaultRevenueCategoryId ??
        null;
      const resolvedCostCenterId =
        input.costCenterId ?? ar.costCenterId ?? bankTx.costCenterId ?? null;

      await tx
        .update(accountsReceivable)
        .set({
          status: isFullSettlement ? "paid" : "partially_paid",
          paidAmount: totalPaid.toFixed(2),
          interestAmount: round2(Number(ar.interestAmount ?? 0) + accessory).toFixed(2),
          paymentDate: bankTx.postedAt,
          paymentMethod: ar.paymentMethod ?? "transfer",
          bankAccountId: bankTx.bankAccountId,
          updatedAt: new Date(),
        })
        .where(eq(accountsReceivable.id, ar.id));

      await updateBankTransactionInternal(
        {
          companyId: ctx.companyId,
          transactionId: bankTx.id,
          values: {
            status: "matched",
            amount: principalForBankTx.toFixed(2),
            matchedAccountReceivableId: ar.id,
            categoryId: resolvedCategoryId,
            costCenterId: resolvedCostCenterId,
            matchedAt: new Date(),
            matchedByUserId: ctx.userId,
            notes: input.notes ?? bankTx.notes,
          },
        },
        tx,
      );

      if (accessory > 0) {
        const interestCategoryId =
          settings?.defaultInterestCategoryId ??
          (
            await tx
              .select({ id: financialCategories.id })
              .from(financialCategories)
              .where(
                and(
                  eq(financialCategories.companyId, ctx.companyId),
                  eq(financialCategories.systemRole, "default_interest_income"),
                ),
              )
              .limit(1)
          )[0]?.id ??
          null;

        await insertBankTransactionForCompany(
          {
            companyId: ctx.companyId,
            bankAccountId: bankTx.bankAccountId,
            postedAt: bankTx.postedAt,
            amount: accessory,
            description: `Juros/multa (conciliação) - ${ar.description}`,
            documentNumber: bankTx.documentNumber,
            source: bankTx.source as BankTransactionSource,
            importBatchId: `reconcile-accessory:${bankTx.id}`,
            status: "matched",
            categoryId: interestCategoryId,
            costCenterId: resolvedCostCenterId,
            matchedAt: new Date(),
            matchedByUserId: ctx.userId,
          },
          tx,
        );
      }

      return { ok: true };
    }

    if (input.kind === "payable" && input.accountPayableId) {
      if (!can(ctx, "accounts-payable:manage")) {
        throw new ForbiddenError();
      }
      if (txAmount >= 0) {
        return {
          ok: false,
          error: "Apenas lançamentos de saída (débito) podem ser vinculados a Contas a Pagar.",
        };
      }

      const [ap] = await tx
        .select()
        .from(accountsPayable)
        .where(
          and(
            eq(accountsPayable.companyId, ctx.companyId),
            eq(accountsPayable.id, input.accountPayableId),
            isNull(accountsPayable.archivedAt),
          ),
        )
        .limit(1);

      if (!ap || ap.status === "paid" || ap.status === "canceled") {
        return { ok: false, error: "Conta a pagar não está em aberto para conciliação." };
      }

      const paidNow = Math.abs(txAmount);
      const previousPaid = Number(ap.paidAmount ?? 0);
      const nominal = Number(ap.amount);
      const remainingBefore = Math.max(0, round2(nominal - previousPaid));
      const totalPaid = round2(previousPaid + paidNow);
      const isFullSettlement = paidNow >= remainingBefore - 0.05;
      const extraInterest =
        isFullSettlement && paidNow > remainingBefore + 0.05
          ? round2(paidNow - remainingBefore)
          : 0;

      await tx
        .update(accountsPayable)
        .set({
          status: isFullSettlement ? "paid" : "partially_paid",
          paidAmount: totalPaid.toFixed(2),
          interestAmount: round2(Number(ap.interestAmount ?? 0) + extraInterest).toFixed(2),
          paymentDate: bankTx.postedAt,
          paymentMethod: ap.paymentMethod ?? "transfer",
          bankAccountId: bankTx.bankAccountId,
          updatedAt: new Date(),
        })
        .where(eq(accountsPayable.id, ap.id));

      await updateBankTransactionInternal(
        {
          companyId: ctx.companyId,
          transactionId: bankTx.id,
          values: {
            status: "matched",
            matchedAccountPayableId: ap.id,
            categoryId: input.categoryId ?? ap.categoryId ?? bankTx.categoryId,
            costCenterId: input.costCenterId ?? ap.costCenterId ?? bankTx.costCenterId,
            matchedAt: new Date(),
            matchedByUserId: ctx.userId,
            notes: input.notes ?? bankTx.notes,
          },
        },
        tx,
      );

      return { ok: true };
    }

    // Conciliação direta por categoria DRE (tarifas, impostos, despesas/receitas diretas)
    if (!input.categoryId) {
      return { ok: false, error: "Selecione uma categoria DRE para conciliar." };
    }

    await updateBankTransactionInternal(
      {
        companyId: ctx.companyId,
        transactionId: bankTx.id,
        values: {
          status: "matched",
          categoryId: input.categoryId,
          costCenterId: input.costCenterId ?? bankTx.costCenterId,
          matchedAt: new Date(),
          matchedByUserId: ctx.userId,
          notes: input.notes ?? bankTx.notes,
        },
      },
      tx,
    );

    return { ok: true };
  });
}

/**
 * Desfaz a conciliação (ou restaura lançamento ignorado) revertendo a baixa no CR/CP se houver vínculo.
 */
export async function unmatchBankTransactionService(
  transactionId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    const [bankTx] = await tx
      .select()
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          eq(bankTransactions.id, transactionId),
        ),
      )
      .limit(1);

    if (!bankTx) {
      return { ok: false, error: "Lançamento bancário não encontrado." };
    }

    if (bankTx.source === "opening_balance" || bankTx.source === "transfer") {
      return {
        ok: false,
        error: "Saldo inicial e transferências entre contas não podem ser desconciliados.",
      };
    }

    if (bankTx.status === "ignored") {
      await updateBankTransactionInternal(
        {
          companyId: ctx.companyId,
          transactionId: bankTx.id,
          values: { status: "unmatched" },
        },
        tx,
      );
      return { ok: true };
    }

    if (bankTx.status !== "matched") {
      return { ok: true };
    }

    if (bankTx.matchedAccountReceivableId) {
      const accessoryRestored = await deleteSyntheticAccessoryTransactionsForCompany(
        ctx.companyId,
        bankTx.id,
        tx,
      );
      const restoredAmount = round2(Number(bankTx.amount) + accessoryRestored);

      const [ar] = await tx
        .select()
        .from(accountsReceivable)
        .where(
          and(
            eq(accountsReceivable.companyId, ctx.companyId),
            eq(accountsReceivable.id, bankTx.matchedAccountReceivableId),
          ),
        )
        .limit(1);

      if (ar && ar.status !== "canceled") {
        const nextPaid = Math.max(0, round2(Number(ar.paidAmount ?? 0) - restoredAmount));
        const nextInterest = Math.max(
          0,
          round2(Number(ar.interestAmount ?? 0) - accessoryRestored),
        );
        await tx
          .update(accountsReceivable)
          .set({
            status: nextPaid <= 0.005 ? "pending" : "partially_paid",
            paidAmount: nextPaid <= 0.005 ? null : nextPaid.toFixed(2),
            interestAmount: nextInterest.toFixed(2),
            paymentDate: nextPaid <= 0.005 ? null : ar.paymentDate,
            updatedAt: new Date(),
          })
          .where(eq(accountsReceivable.id, ar.id));
      }

      await updateBankTransactionInternal(
        {
          companyId: ctx.companyId,
          transactionId: bankTx.id,
          values: {
            status: "unmatched",
            amount: restoredAmount.toFixed(2),
            matchedAccountReceivableId: null,
            matchedAt: null,
            matchedByUserId: null,
          },
        },
        tx,
      );

      return { ok: true };
    }

    if (bankTx.matchedAccountPayableId) {
      const paidReverted = Math.abs(Number(bankTx.amount));

      const [ap] = await tx
        .select()
        .from(accountsPayable)
        .where(
          and(
            eq(accountsPayable.companyId, ctx.companyId),
            eq(accountsPayable.id, bankTx.matchedAccountPayableId),
          ),
        )
        .limit(1);

      if (ap && ap.status !== "canceled") {
        const nextPaid = Math.max(0, round2(Number(ap.paidAmount ?? 0) - paidReverted));
        await tx
          .update(accountsPayable)
          .set({
            status: nextPaid <= 0.005 ? "pending" : "partially_paid",
            paidAmount: nextPaid <= 0.005 ? null : nextPaid.toFixed(2),
            paymentDate: nextPaid <= 0.005 ? null : ap.paymentDate,
            updatedAt: new Date(),
          })
          .where(eq(accountsPayable.id, ap.id));
      }

      await updateBankTransactionInternal(
        {
          companyId: ctx.companyId,
          transactionId: bankTx.id,
          values: {
            status: "unmatched",
            matchedAccountPayableId: null,
            matchedAt: null,
            matchedByUserId: null,
          },
        },
        tx,
      );

      return { ok: true };
    }

    await updateBankTransactionInternal(
      {
        companyId: ctx.companyId,
        transactionId: bankTx.id,
        values: {
          status: "unmatched",
          matchedAt: null,
          matchedByUserId: null,
        },
      },
      tx,
    );

    return { ok: true };
  });
}
