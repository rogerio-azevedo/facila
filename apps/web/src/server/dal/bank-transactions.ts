import "server-only";

import crypto from "node:crypto";
import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import {
  findMatchingReconciliationRule,
  type ReconciliationRuleCandidate,
} from "@/lib/reconciliation-matcher";
import type {
  BankTransactionSource,
  BankTransactionStatus,
} from "@/schemas/bank-transactions";
import { db, type DbTransaction } from "@/server/db";
import { bankTransactions } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type BankTransactionRecord = typeof bankTransactions.$inferSelect;

export type BankAccountLedgerStats = {
  balance: number;
  unmatchedCount: number;
};

export type InsertBankTransactionParams = {
  companyId: string;
  bankAccountId: string;
  postedAt: Date;
  amount: number;
  description: string;
  documentNumber?: string | null;
  externalFitId?: string | null;
  fingerprintHash?: string | null;
  source: BankTransactionSource;
  importBatchId: string;
  status?: BankTransactionStatus;
  matchedAccountReceivableId?: string | null;
  matchedAccountPayableId?: string | null;
  transferPairTransactionId?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
  matchedAt?: Date | null;
  matchedByUserId?: string | null;
  notes?: string | null;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export function computeStatementFingerprint(params: {
  postedAtYmd: string;
  amount: number;
  description: string;
}): string {
  const normalizedDesc = params.description
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return crypto
    .createHash("sha256")
    .update(`${params.postedAtYmd}|${params.amount.toFixed(2)}|${normalizedDesc}`)
    .digest("hex");
}

export async function findBankTransactionByExternalFitIdForCompany(
  companyId: string,
  bankAccountId: string,
  externalFitId: string,
  tx?: DbTransaction,
): Promise<{ id: string } | null> {
  const [row] = await dbOrTx(tx)
    .select({ id: bankTransactions.id })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, companyId),
        eq(bankTransactions.bankAccountId, bankAccountId),
        eq(bankTransactions.externalFitId, externalFitId),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function findMatchedBankTransactionByReceivableIdForCompany(
  companyId: string,
  bankAccountId: string,
  accountReceivableId: string,
  tx?: DbTransaction,
): Promise<{ id: string } | null> {
  const [row] = await dbOrTx(tx)
    .select({ id: bankTransactions.id })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, companyId),
        eq(bankTransactions.bankAccountId, bankAccountId),
        eq(bankTransactions.matchedAccountReceivableId, accountReceivableId),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function listUnmatchedStatementTransactionsInWindowForCompany(
  params: {
    companyId: string;
    bankAccountId: string;
    from: Date;
    to: Date;
  },
  tx?: DbTransaction,
): Promise<
  Array<{
    id: string;
    postedAt: Date;
    amount: string;
    description: string;
    documentNumber: string | null;
  }>
> {
  return dbOrTx(tx)
    .select({
      id: bankTransactions.id,
      postedAt: bankTransactions.postedAt,
      amount: bankTransactions.amount,
      description: bankTransactions.description,
      documentNumber: bankTransactions.documentNumber,
    })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, params.companyId),
        eq(bankTransactions.bankAccountId, params.bankAccountId),
        eq(bankTransactions.status, "unmatched"),
        inArray(bankTransactions.source, ["inter_statement_api", "ofx_import"]),
        gte(bankTransactions.postedAt, params.from),
        lte(bankTransactions.postedAt, params.to),
      ),
    );
}

export async function listUnlinkedInterSettlementTransactionsInWindowForCompany(
  params: {
    companyId: string;
    bankAccountId: string;
    from: Date;
    to: Date;
  },
  tx?: DbTransaction,
): Promise<
  Array<{
    id: string;
    postedAt: Date;
    amount: string;
    matchedAccountReceivableId: string | null;
  }>
> {
  return dbOrTx(tx)
    .select({
      id: bankTransactions.id,
      postedAt: bankTransactions.postedAt,
      amount: bankTransactions.amount,
      matchedAccountReceivableId: bankTransactions.matchedAccountReceivableId,
    })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, params.companyId),
        eq(bankTransactions.bankAccountId, params.bankAccountId),
        eq(bankTransactions.status, "matched"),
        inArray(bankTransactions.source, ["inter_webhook", "inter_sync"]),
        isNotNull(bankTransactions.matchedAccountReceivableId),
        isNull(bankTransactions.fingerprintHash),
        gte(bankTransactions.postedAt, params.from),
        lte(bankTransactions.postedAt, params.to),
      ),
    );
}

/**
 * Insere lançamento no extrato bancário (uso interno de webhooks/crons/services com companyId verificado).
 */
export async function insertBankTransactionForCompany(
  params: InsertBankTransactionParams,
  tx?: DbTransaction,
): Promise<BankTransactionRecord> {
  const [row] = await dbOrTx(tx)
    .insert(bankTransactions)
    .values({
      companyId: params.companyId,
      bankAccountId: params.bankAccountId,
      postedAt: params.postedAt,
      amount: params.amount.toFixed(2),
      description: params.description,
      documentNumber: params.documentNumber ?? null,
      externalFitId: params.externalFitId ?? null,
      fingerprintHash: params.fingerprintHash ?? null,
      source: params.source,
      importBatchId: params.importBatchId,
      status: params.status ?? "unmatched",
      matchedAccountReceivableId: params.matchedAccountReceivableId ?? null,
      matchedAccountPayableId: params.matchedAccountPayableId ?? null,
      transferPairTransactionId: params.transferPairTransactionId ?? null,
      categoryId: params.categoryId ?? null,
      costCenterId: params.costCenterId ?? null,
      matchedAt: params.matchedAt ?? null,
      matchedByUserId: params.matchedByUserId ?? null,
      notes: params.notes ?? null,
    })
    .returning();

  return row!;
}

/**
 * Ingestão idempotente de itens de extrato (API Inter ou OFX), deduplicando por externalFitId
 * e fingerprintHash e aplicando regras automáticas de categorização/conciliação quando fornecidas.
 */
export async function ingestBankStatementEntriesForCompany(params: {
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
  rules?: ReconciliationRuleCandidate[];
  actorUserId?: string | null;
}): Promise<{
  inserted: number;
  skippedDuplicates: number;
  autoMatched: number;
  autoCategorized: number;
  importBatchId: string;
}> {
  const importBatchId = `${params.source}:${Date.now()}`;
  if (params.entries.length === 0) {
    return {
      inserted: 0,
      skippedDuplicates: 0,
      autoMatched: 0,
      autoCategorized: 0,
      importBatchId,
    };
  }

  const fitIds = params.entries
    .map((e) => e.externalFitId)
    .filter((v): v is string => Boolean(v));
  const computedEntries = params.entries.map((entry) => ({
    ...entry,
    fp:
      entry.fingerprintHash ??
      computeStatementFingerprint({
        postedAtYmd: entry.postedAtYmd,
        amount: entry.amount,
        description: entry.description,
      }),
  }));
  const fingerprints = computedEntries.map((e) => e.fp);

  const [existingByFit, existingByFp] = await Promise.all([
    fitIds.length > 0
      ? db
          .select({ externalFitId: bankTransactions.externalFitId })
          .from(bankTransactions)
          .where(
            and(
              eq(bankTransactions.companyId, params.companyId),
              eq(bankTransactions.bankAccountId, params.bankAccountId),
              inArray(bankTransactions.externalFitId, fitIds),
            ),
          )
      : Promise.resolve([]),
    fingerprints.length > 0
      ? db
          .select({ fingerprintHash: bankTransactions.fingerprintHash })
          .from(bankTransactions)
          .where(
            and(
              eq(bankTransactions.companyId, params.companyId),
              eq(bankTransactions.bankAccountId, params.bankAccountId),
              inArray(bankTransactions.fingerprintHash, fingerprints),
            ),
          )
      : Promise.resolve([]),
  ]);

  const seenFitIds = new Set(existingByFit.map((r) => r.externalFitId).filter(Boolean));
  const seenFingerprints = new Set(
    existingByFp.map((r) => r.fingerprintHash).filter(Boolean),
  );

  const rules = params.rules ?? [];
  let inserted = 0;
  let skippedDuplicates = 0;
  let autoMatched = 0;
  let autoCategorized = 0;

  for (const entry of computedEntries) {
    if (
      (entry.externalFitId && seenFitIds.has(entry.externalFitId)) ||
      seenFingerprints.has(entry.fp)
    ) {
      skippedDuplicates += 1;
      continue;
    }

    const matchedRule =
      rules.length > 0
        ? findMatchingReconciliationRule({
            bankAccountId: params.bankAccountId,
            amount: entry.amount,
            description: entry.description,
            rules,
          })
        : null;

    const shouldAutoMatch = Boolean(matchedRule?.autoApply);

    const [created] = await db
      .insert(bankTransactions)
      .values({
        companyId: params.companyId,
        bankAccountId: params.bankAccountId,
        postedAt: entry.postedAt,
        amount: entry.amount.toFixed(2),
        description: entry.description,
        documentNumber: entry.documentNumber ?? null,
        externalFitId: entry.externalFitId ?? null,
        fingerprintHash: entry.fp,
        source: params.source,
        importBatchId,
        status: shouldAutoMatch ? "matched" : "unmatched",
        categoryId: matchedRule?.categoryId ?? null,
        costCenterId: matchedRule?.costCenterId ?? null,
        matchedAt: shouldAutoMatch ? new Date() : null,
        matchedByUserId: shouldAutoMatch ? (params.actorUserId ?? null) : null,
      })
      .onConflictDoNothing()
      .returning({ id: bankTransactions.id });

    if (!created) {
      skippedDuplicates += 1;
      continue;
    }

    if (entry.externalFitId) seenFitIds.add(entry.externalFitId);
    seenFingerprints.add(entry.fp);
    inserted += 1;
    if (matchedRule?.categoryId) autoCategorized += 1;
    if (shouldAutoMatch) autoMatched += 1;
  }

  return { inserted, skippedDuplicates, autoMatched, autoCategorized, importBatchId };
}

export async function getBankTransactionById(
  transactionId: string,
  tx?: DbTransaction,
): Promise<BankTransactionRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:read")) {
    throw new ForbiddenError();
  }

  const [row] = await dbOrTx(tx)
    .select()
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, ctx.companyId),
        eq(bankTransactions.id, transactionId),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function getOpeningBalanceTransactionForCompanyInternal(
  companyId: string,
  bankAccountId: string,
  tx?: DbTransaction,
): Promise<{ id: string; postedAt: Date; amount: string } | null> {
  const [row] = await dbOrTx(tx)
    .select({
      id: bankTransactions.id,
      postedAt: bankTransactions.postedAt,
      amount: bankTransactions.amount,
    })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, companyId),
        eq(bankTransactions.bankAccountId, bankAccountId),
        eq(bankTransactions.source, "opening_balance"),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function getOpeningBalanceTransaction(
  bankAccountId: string,
  tx?: DbTransaction,
): Promise<BankTransactionRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:read")) {
    throw new ForbiddenError();
  }

  const [row] = await dbOrTx(tx)
    .select()
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, ctx.companyId),
        eq(bankTransactions.bankAccountId, bankAccountId),
        eq(bankTransactions.source, "opening_balance"),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function listBankTransactionsByAccount(
  bankAccountId: string,
  limit = 50,
): Promise<BankTransactionRecord[]> {
  return listBankTransactionsFiltered({ bankAccountId, limit });
}

export async function listBankTransactionsFiltered(params: {
  bankAccountId: string;
  status?: BankTransactionStatus;
  from?: Date;
  to?: Date;
  q?: string;
  limit?: number;
}): Promise<BankTransactionRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(bankTransactions.companyId, ctx.companyId),
    eq(bankTransactions.bankAccountId, params.bankAccountId),
  ];

  if (params.status) {
    conditions.push(eq(bankTransactions.status, params.status));
  }
  if (params.from) {
    conditions.push(gte(bankTransactions.postedAt, params.from));
  }
  if (params.to) {
    conditions.push(lte(bankTransactions.postedAt, params.to));
  }
  if (params.q?.trim()) {
    const term = `%${params.q.trim()}%`;
    conditions.push(
      or(
        ilike(bankTransactions.description, term),
        ilike(bankTransactions.documentNumber, term),
      )!,
    );
  }

  return db
    .select()
    .from(bankTransactions)
    .where(and(...conditions))
    .orderBy(desc(bankTransactions.postedAt), desc(bankTransactions.createdAt))
    .limit(params.limit ?? 250);
}

export async function getBankAccountStatsMap(): Promise<
  Record<string, BankAccountLedgerStats>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      bankAccountId: bankTransactions.bankAccountId,
      balance: sql<string>`coalesce(sum(${bankTransactions.amount}), 0)::text`,
      unmatchedCount: sql<number>`count(*) filter (where ${bankTransactions.status} = 'unmatched')::int`,
    })
    .from(bankTransactions)
    .where(eq(bankTransactions.companyId, ctx.companyId))
    .groupBy(bankTransactions.bankAccountId);

  const map: Record<string, BankAccountLedgerStats> = {};
  for (const row of rows) {
    map[row.bankAccountId] = {
      balance: Number(row.balance),
      unmatchedCount: Number(row.unmatchedCount ?? 0),
    };
  }
  return map;
}

export async function getBankAccountComputedBalances(): Promise<Record<string, number>> {
  const stats = await getBankAccountStatsMap();
  const map: Record<string, number> = {};
  for (const [id, entry] of Object.entries(stats)) {
    map[id] = entry.balance;
  }
  return map;
}

export async function upsertOpeningBalanceTransaction(
  params: {
    bankAccountId: string;
    postedAt: Date;
    amount: number;
  },
  tx?: DbTransaction,
): Promise<BankTransactionRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);
  const [existing] = await database
    .select({ id: bankTransactions.id })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, ctx.companyId),
        eq(bankTransactions.bankAccountId, params.bankAccountId),
        eq(bankTransactions.source, "opening_balance"),
      ),
    )
    .limit(1);

  if (existing) {
    const [updated] = await database
      .update(bankTransactions)
      .set({
        postedAt: params.postedAt,
        amount: params.amount.toFixed(2),
        status: "matched",
        matchedAt: new Date(),
        matchedByUserId: ctx.userId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          eq(bankTransactions.id, existing.id),
        ),
      )
      .returning();

    return updated!;
  }

  const [created] = await database
    .insert(bankTransactions)
    .values({
      companyId: ctx.companyId,
      bankAccountId: params.bankAccountId,
      postedAt: params.postedAt,
      amount: params.amount.toFixed(2),
      description: "Saldo inicial",
      source: "opening_balance",
      importBatchId: `opening:${params.bankAccountId}`,
      status: "matched",
      matchedAt: new Date(),
      matchedByUserId: ctx.userId,
    })
    .returning();

  return created!;
}

export async function createPairedTransferTransactions(
  params: {
    fromBankAccountId: string;
    toBankAccountId: string;
    fromAccountName: string;
    toAccountName: string;
    postedAt: Date;
    amount: number;
    description?: string;
  },
  tx?: DbTransaction,
): Promise<{ debitTx: BankTransactionRecord; creditTx: BankTransactionRecord }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);
  const batchId = `transfer:${crypto.randomUUID()}`;
  const absAmount = Math.abs(params.amount);
  const baseDesc = params.description?.trim();
  const debitDescription = baseDesc
    ? `Transferência para ${params.toAccountName} — ${baseDesc}`
    : `Transferência para ${params.toAccountName}`;
  const creditDescription = baseDesc
    ? `Transferência de ${params.fromAccountName} — ${baseDesc}`
    : `Transferência de ${params.fromAccountName}`;
  const now = new Date();

  const [debitTx] = await database
    .insert(bankTransactions)
    .values({
      companyId: ctx.companyId,
      bankAccountId: params.fromBankAccountId,
      postedAt: params.postedAt,
      amount: (-absAmount).toFixed(2),
      description: debitDescription,
      source: "transfer",
      importBatchId: batchId,
      status: "matched",
      matchedAt: now,
      matchedByUserId: ctx.userId,
    })
    .returning();

  const [creditTx] = await database
    .insert(bankTransactions)
    .values({
      companyId: ctx.companyId,
      bankAccountId: params.toBankAccountId,
      postedAt: params.postedAt,
      amount: absAmount.toFixed(2),
      description: creditDescription,
      source: "transfer",
      importBatchId: batchId,
      status: "matched",
      transferPairTransactionId: debitTx!.id,
      matchedAt: now,
      matchedByUserId: ctx.userId,
    })
    .returning();

  const [linkedDebit] = await database
    .update(bankTransactions)
    .set({
      transferPairTransactionId: creditTx!.id,
      updatedAt: now,
    })
    .where(eq(bankTransactions.id, debitTx!.id))
    .returning();

  return { debitTx: linkedDebit!, creditTx: creditTx! };
}

export async function updateBankTransactionCategory(
  params: {
    transactionId: string;
    categoryId?: string | null;
    costCenterId?: string | null;
  },
  tx?: DbTransaction,
): Promise<BankTransactionRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(bankTransactions)
    .set({
      ...(params.categoryId !== undefined ? { categoryId: params.categoryId } : {}),
      ...(params.costCenterId !== undefined ? { costCenterId: params.costCenterId } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankTransactions.companyId, ctx.companyId),
        eq(bankTransactions.id, params.transactionId),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function ignoreBankTransaction(
  transactionId: string,
  tx?: DbTransaction,
): Promise<BankTransactionRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-transactions:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(bankTransactions)
    .set({
      status: "ignored",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankTransactions.companyId, ctx.companyId),
        eq(bankTransactions.id, transactionId),
        eq(bankTransactions.status, "unmatched"),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function updateBankTransactionInternal(
  params: {
    companyId: string;
    transactionId: string;
    values: Partial<typeof bankTransactions.$inferInsert>;
  },
  tx?: DbTransaction,
): Promise<BankTransactionRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(bankTransactions)
    .set({
      ...params.values,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankTransactions.companyId, params.companyId),
        eq(bankTransactions.id, params.transactionId),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function deleteSyntheticAccessoryTransactionsForCompany(
  companyId: string,
  parentTransactionId: string,
  tx?: DbTransaction,
): Promise<number> {
  const deleted = await dbOrTx(tx)
    .delete(bankTransactions)
    .where(
      and(
        eq(bankTransactions.companyId, companyId),
        eq(bankTransactions.importBatchId, `reconcile-accessory:${parentTransactionId}`),
      ),
    )
    .returning({ amount: bankTransactions.amount });

  return deleted.reduce((sum, row) => sum + Number(row.amount), 0);
}

export async function deleteAllBankTransactionsForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(bankTransactions).where(eq(bankTransactions.companyId, companyId));
}
