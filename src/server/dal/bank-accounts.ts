import "server-only";

import { and, asc, count, desc, eq, isNull, ne } from "drizzle-orm";

import type { BankAccountInput, BankAccountStatus, BankAccountType } from "@/schemas/bank-accounts";
import { db, type DbTransaction } from "@/server/db";
import { bankAccounts } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type BankAccountRecord = typeof bankAccounts.$inferSelect;

export type BankAccountSafeRecord = {
  id: string;
  companyId: string;
  name: string;
  accountType: BankAccountType;
  bankCode: string | null;
  bankName: string | null;
  agency: string | null;
  agencyDigit: string | null;
  accountNumber: string | null;
  accountDigit: string | null;
  lateFeePercent: number | null;
  dailyInterestPercent: number | null;
  paymentInstructions: string | null;
  currency: string;
  isDefault: boolean;
  status: BankAccountStatus;
  statementSyncStartDate: string | null;
  hasInterCredentials: boolean;
  interCertFilename: string | null;
  interCredentialsUploadedAt: Date | null;
  hasInterWebhook: boolean;
  interWebhookRegisteredAt: Date | null;
  interLastSyncAt: Date | null;
  interLastBalance: number | null;
  interLastBalanceAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type BankAccountOption = {
  id: string;
  name: string;
  bankCode: string | null;
  bankName: string | null;
  isDefault: boolean;
  hasInterCredentials: boolean;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function toYmdOrNull(value: Date | null | undefined): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function parseYmdToDateOrNull(ymd: string | null | undefined): Date | null {
  if (!ymd) return null;
  return new Date(`${ymd}T00:00:00.000Z`);
}

function sanitizeBankAccount(row: BankAccountRecord): BankAccountSafeRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    name: row.name,
    accountType: row.accountType as BankAccountType,
    bankCode: row.bankCode,
    bankName: row.bankName,
    agency: row.agency,
    agencyDigit: row.agencyDigit,
    accountNumber: row.accountNumber,
    accountDigit: row.accountDigit,
    lateFeePercent: row.lateFeePercent !== null ? Number(row.lateFeePercent) : null,
    dailyInterestPercent:
      row.dailyInterestPercent !== null ? Number(row.dailyInterestPercent) : null,
    paymentInstructions: row.paymentInstructions,
    currency: row.currency,
    isDefault: row.isDefault,
    status: row.status as BankAccountStatus,
    statementSyncStartDate: toYmdOrNull(row.statementSyncStartDate),
    hasInterCredentials: Boolean(
      row.interClientId &&
        row.interClientSecretCiphertext &&
        row.interCertFileKey &&
        row.interKeyFileKey,
    ),
    interCertFilename: row.interCertFilename,
    interCredentialsUploadedAt: row.interCredentialsUploadedAt,
    hasInterWebhook: Boolean(row.interWebhookToken),
    interWebhookRegisteredAt: row.interWebhookRegisteredAt,
    interLastSyncAt: row.interLastSyncAt,
    interLastBalance: row.interLastBalance !== null ? Number(row.interLastBalance) : null,
    interLastBalanceAt: row.interLastBalanceAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listBankAccounts(): Promise<BankAccountSafeRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-accounts:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select()
    .from(bankAccounts)
    .where(and(eq(bankAccounts.companyId, ctx.companyId), isNull(bankAccounts.archivedAt)))
    .orderBy(desc(bankAccounts.isDefault), asc(bankAccounts.name));

  return rows.map(sanitizeBankAccount);
}

export async function listBankAccountOptions(): Promise<BankAccountOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-accounts:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      id: bankAccounts.id,
      name: bankAccounts.name,
      bankCode: bankAccounts.bankCode,
      bankName: bankAccounts.bankName,
      isDefault: bankAccounts.isDefault,
      interClientId: bankAccounts.interClientId,
      interClientSecretCiphertext: bankAccounts.interClientSecretCiphertext,
      interCertFileKey: bankAccounts.interCertFileKey,
      interKeyFileKey: bankAccounts.interKeyFileKey,
    })
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.companyId, ctx.companyId),
        eq(bankAccounts.status, "active"),
        isNull(bankAccounts.archivedAt),
      ),
    )
    .orderBy(desc(bankAccounts.isDefault), asc(bankAccounts.name));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    bankCode: row.bankCode,
    bankName: row.bankName,
    isDefault: row.isDefault,
    hasInterCredentials: Boolean(
      row.interClientId &&
        row.interClientSecretCiphertext &&
        row.interCertFileKey &&
        row.interKeyFileKey,
    ),
  }));
}

export async function getBankAccountById(
  bankAccountId: string,
): Promise<BankAccountSafeRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-accounts:read")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .select()
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.companyId, ctx.companyId),
        eq(bankAccounts.id, bankAccountId),
        isNull(bankAccounts.archivedAt),
      ),
    )
    .limit(1);

  return row ? sanitizeBankAccount(row) : null;
}

export async function createBankAccount(
  input: BankAccountInput,
  tx?: DbTransaction,
): Promise<BankAccountSafeRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-accounts:manage")) {
    throw new ForbiddenError();
  }

  const run = async (database: DbTransaction | typeof db) => {
    const existing = await database
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, ctx.companyId), isNull(bankAccounts.archivedAt)))
      .limit(1);

    const isDefault =
      input.status === "active" && (input.isDefault || existing.length === 0);

    if (isDefault) {
      await database
        .update(bankAccounts)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(and(eq(bankAccounts.companyId, ctx.companyId), eq(bankAccounts.isDefault, true)));
    }

    const [created] = await database
      .insert(bankAccounts)
      .values({
        companyId: ctx.companyId,
        name: input.name,
        accountType: input.accountType,
        bankCode: input.bankCode,
        bankName: input.bankName,
        agency: input.agency,
        agencyDigit: input.agencyDigit,
        accountNumber: input.accountNumber,
        accountDigit: input.accountDigit,
        lateFeePercent:
          input.lateFeePercent !== null ? input.lateFeePercent.toFixed(2) : null,
        dailyInterestPercent:
          input.dailyInterestPercent !== null ? input.dailyInterestPercent.toFixed(4) : null,
        paymentInstructions: input.paymentInstructions,
        currency: input.currency,
        isDefault,
        status: input.status,
        statementSyncStartDate: parseYmdToDateOrNull(input.statementSyncStartDate),
        createdByUserId: ctx.userId,
      })
      .returning();

    return sanitizeBankAccount(created!);
  };

  if (tx) {
    return run(tx);
  }

  return db.transaction(run);
}

export async function updateBankAccount(
  bankAccountId: string,
  input: BankAccountInput,
  tx?: DbTransaction,
): Promise<BankAccountSafeRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-accounts:manage")) {
    throw new ForbiddenError();
  }

  const run = async (database: DbTransaction | typeof db) => {
    const nextIsDefault = input.status === "active" ? input.isDefault : false;

    if (nextIsDefault) {
      await database
        .update(bankAccounts)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(
          and(
            eq(bankAccounts.companyId, ctx.companyId),
            ne(bankAccounts.id, bankAccountId),
            eq(bankAccounts.isDefault, true),
          ),
        );
    }

    const [updated] = await database
      .update(bankAccounts)
      .set({
        name: input.name,
        accountType: input.accountType,
        bankCode: input.bankCode,
        bankName: input.bankName,
        agency: input.agency,
        agencyDigit: input.agencyDigit,
        accountNumber: input.accountNumber,
        accountDigit: input.accountDigit,
        lateFeePercent:
          input.lateFeePercent !== null ? input.lateFeePercent.toFixed(2) : null,
        dailyInterestPercent:
          input.dailyInterestPercent !== null ? input.dailyInterestPercent.toFixed(4) : null,
        paymentInstructions: input.paymentInstructions,
        currency: input.currency,
        isDefault: nextIsDefault,
        status: input.status,
        statementSyncStartDate: parseYmdToDateOrNull(input.statementSyncStartDate),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bankAccounts.companyId, ctx.companyId),
          eq(bankAccounts.id, bankAccountId),
          isNull(bankAccounts.archivedAt),
        ),
      )
      .returning();

    return updated ? sanitizeBankAccount(updated) : null;
  };

  if (tx) {
    return run(tx);
  }

  return db.transaction(run);
}

export async function archiveBankAccount(
  bankAccountId: string,
  tx?: DbTransaction,
): Promise<boolean> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:credentials")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(bankAccounts)
    .set({
      status: "archived",
      isDefault: false,
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankAccounts.companyId, ctx.companyId),
        eq(bankAccounts.id, bankAccountId),
        isNull(bankAccounts.archivedAt),
      ),
    )
    .returning({ id: bankAccounts.id });

  return Boolean(updated);
}

export async function updateBankAccountStatementCutoff(
  bankAccountId: string,
  statementSyncStartDate: string | null,
  tx?: DbTransaction,
): Promise<BankAccountSafeRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-accounts:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(bankAccounts)
    .set({
      statementSyncStartDate: parseYmdToDateOrNull(statementSyncStartDate),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankAccounts.companyId, ctx.companyId),
        eq(bankAccounts.id, bankAccountId),
        isNull(bankAccounts.archivedAt),
      ),
    )
    .returning();

  return updated ? sanitizeBankAccount(updated) : null;
}

export async function getBankAccountStatementSyncStartDateForCompanyInternal(
  companyId: string,
  bankAccountId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ statementSyncStartDate: bankAccounts.statementSyncStartDate })
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.companyId, companyId),
        eq(bankAccounts.id, bankAccountId),
        isNull(bankAccounts.archivedAt),
      ),
    )
    .limit(1);

  return toYmdOrNull(row?.statementSyncStartDate);
}

export async function countBankAccountsForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(bankAccounts)
    .where(eq(bankAccounts.companyId, companyId));

  return Number(row?.total ?? 0);
}
