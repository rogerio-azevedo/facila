import "server-only";

import crypto from "node:crypto";
import { and, count, desc, eq, ilike, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";

import { computeSettlementOutcome, parseCompetenceMonth } from "@/lib/billing";
import type {
  AccountReceivableListQuery,
  AccountReceivableUpdateInput,
  SettleAccountReceivableInput,
} from "@/schemas/accounts-receivable";
import { db, type DbTransaction } from "@/server/db";
import { accountsReceivable } from "@/server/db/schema";
import {
  ForbiddenError,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { getClientById } from "@/server/dal/clients";
import { getContractById } from "@/server/dal/contracts";
import { can } from "@/server/policies";

export type AccountReceivableListItem = {
  id: string;
  clientId: string;
  contractId: string | null;
  origin: "batch_billing" | "manual" | "sales_order" | "service_order";
  installmentNumber: number | null;
  installmentTotal: number | null;
  description: string;
  amount: string;
  paidAmount: string | null;
  interestAmount: string;
  fineAmount: string;
  discountAmount: string;
  unconditionalDiscount: string;
  withheldTotal: string | null;
  competenceDate: Date;
  issueDate: Date;
  dueDate: Date;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  paymentDate: Date | null;
  paymentMethod:
    | "pix"
    | "boleto"
    | "transfer"
    | "cash"
    | "credit_card"
    | "debit_card"
    | "other"
    | null;
  bankAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
  issuerId: string | null;
  nfseStatus: "none" | "pending" | "authorized" | "rejected" | "error" | "canceled";
  activeServiceInvoiceId: string | null;
  boletoProvider: string | null;
  nossoNumero: string | null;
  billingDocumentsSentAt: Date | null;
};

export type AccountReceivableKpiSummary = {
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  overdueAmount: number;
  overdueCount: number;
};

export type AccountReceivableListResult = {
  items: AccountReceivableListItem[];
  total: number;
  summary: AccountReceivableKpiSummary;
};

export type AccountReceivableRecord = typeof accountsReceivable.$inferSelect;

export type AccountReceivableSummary = {
  id: string;
  clientId: string;
  amount: string;
  paidAmount: string | null;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  dueDate: Date;
  competenceDate: Date;
  description: string;
  origin: string;
  nfseStatus: AccountReceivableListItem["nfseStatus"];
  boletoProvider: string | null;
  nossoNumero: string | null;
  billingDocumentsSentAt: Date | null;
};

export type CreateAccountReceivableInput = {
  clientId: string;
  contractId?: string | null;
  salesOrderId?: string | null;
  serviceOrderId?: string | null;
  billingRunId?: string | null;
  origin?: "batch_billing" | "manual" | "sales_order" | "service_order";
  installmentNumber?: number | null;
  installmentTotal?: number | null;
  description: string;
  amount: number;
  competenceDate: Date;
  issueDate: Date;
  dueDate: Date;
  issuerId?: string | null;
  issuerServiceProfileId?: string | null;
  bankAccountId?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
  paymentMethod?:
    | "pix"
    | "boleto"
    | "transfer"
    | "cash"
    | "credit_card"
    | "debit_card"
    | "other"
    | null;
  unconditionalDiscount?: number;
  notes?: string | null;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function generatePublicPaymentToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

const listSelect = {
  id: accountsReceivable.id,
  clientId: accountsReceivable.clientId,
  contractId: accountsReceivable.contractId,
  origin: accountsReceivable.origin,
  installmentNumber: accountsReceivable.installmentNumber,
  installmentTotal: accountsReceivable.installmentTotal,
  description: accountsReceivable.description,
  amount: accountsReceivable.amount,
  paidAmount: accountsReceivable.paidAmount,
  interestAmount: accountsReceivable.interestAmount,
  fineAmount: accountsReceivable.fineAmount,
  discountAmount: accountsReceivable.discountAmount,
  unconditionalDiscount: accountsReceivable.unconditionalDiscount,
  withheldTotal: accountsReceivable.withheldTotal,
  competenceDate: accountsReceivable.competenceDate,
  issueDate: accountsReceivable.issueDate,
  dueDate: accountsReceivable.dueDate,
  status: accountsReceivable.status,
  paymentDate: accountsReceivable.paymentDate,
  paymentMethod: accountsReceivable.paymentMethod,
  bankAccountId: accountsReceivable.bankAccountId,
  categoryId: accountsReceivable.categoryId,
  costCenterId: accountsReceivable.costCenterId,
  issuerId: accountsReceivable.issuerId,
  nfseStatus: accountsReceivable.nfseStatus,
  activeServiceInvoiceId: accountsReceivable.activeServiceInvoiceId,
  boletoProvider: accountsReceivable.boletoProvider,
  nossoNumero: accountsReceivable.nossoNumero,
  billingDocumentsSentAt: accountsReceivable.billingDocumentsSentAt,
};

function mapListRow(
  row: Omit<AccountReceivableListItem, "origin"> & { origin: string },
): AccountReceivableListItem {
  return {
    ...row,
    origin:
      row.origin === "batch_billing" ||
      row.origin === "sales_order" ||
      row.origin === "service_order"
        ? row.origin
        : "manual",
  };
}

function getTodayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function buildListWhere(
  companyId: string,
  query: AccountReceivableListQuery,
  contractIds?: string[],
) {
  const conditions = [
    eq(accountsReceivable.companyId, companyId),
    isNull(accountsReceivable.archivedAt),
  ];

  if (query.clientId) {
    conditions.push(eq(accountsReceivable.clientId, query.clientId));
  }

  if (query.issuerId) {
    conditions.push(eq(accountsReceivable.issuerId, query.issuerId));
  }

  if (query.origin) {
    conditions.push(eq(accountsReceivable.origin, query.origin));
  }

  if (query.competenceMonth) {
    const competenceDate = parseCompetenceMonth(query.competenceMonth);
    conditions.push(eq(accountsReceivable.competenceDate, competenceDate));
  }

  if (query.status === "overdue") {
    const todayUtc = getTodayUtc();
    conditions.push(
      or(
        eq(accountsReceivable.status, "pending"),
        eq(accountsReceivable.status, "partially_paid"),
      )!,
    );
    conditions.push(lt(accountsReceivable.dueDate, todayUtc));
  } else if (query.status) {
    conditions.push(eq(accountsReceivable.status, query.status));
  }

  if (contractIds && query.q) {
    conditions.push(
      or(
        ilike(accountsReceivable.description, `%${query.q}%`),
        contractIds.length > 0 ? inArray(accountsReceivable.contractId, contractIds) : undefined,
      )!,
    );
  } else if (contractIds) {
    conditions.push(inArray(accountsReceivable.contractId, contractIds));
  } else if (query.q) {
    conditions.push(ilike(accountsReceivable.description, `%${query.q}%`));
  }

  return and(...conditions);
}

export async function listAccountsReceivable(
  query: AccountReceivableListQuery,
  options?: { contractIds?: string[] },
): Promise<AccountReceivableListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  const where = buildListWhere(ctx.companyId, query, options?.contractIds);
  const offset = (query.page - 1) * query.pageSize;
  const todayStr = getTodayUtc().toISOString().slice(0, 10);

  const [summaryRows, rows] = await Promise.all([
    db
      .select({
        total: count(),
        totalAmount: sql<string>`coalesce(sum(case when ${accountsReceivable.status} <> 'canceled' then ${accountsReceivable.amount} else 0 end), 0)::text`,
        paidAmount: sql<string>`coalesce(sum(case when ${accountsReceivable.status} in ('paid', 'partially_paid') then coalesce(${accountsReceivable.paidAmount}, ${accountsReceivable.amount}) else 0 end), 0)::text`,
        pendingAmount: sql<string>`coalesce(sum(case when ${accountsReceivable.status} in ('pending', 'partially_paid') then greatest(${accountsReceivable.amount} - coalesce(${accountsReceivable.paidAmount}, 0), 0) else 0 end), 0)::text`,
        overdueAmount: sql<string>`coalesce(sum(case when ${accountsReceivable.status} in ('pending', 'partially_paid') and ${accountsReceivable.dueDate} < ${todayStr}::date then greatest(${accountsReceivable.amount} - coalesce(${accountsReceivable.paidAmount}, 0), 0) else 0 end), 0)::text`,
        overdueCount: sql<number>`count(*) filter (where ${accountsReceivable.status} in ('pending', 'partially_paid') and ${accountsReceivable.dueDate} < ${todayStr}::date)::int`,
      })
      .from(accountsReceivable)
      .where(where),
    db
      .select(listSelect)
      .from(accountsReceivable)
      .where(where)
      .orderBy(desc(accountsReceivable.dueDate), desc(accountsReceivable.createdAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  const s = summaryRows[0];

  return {
    items: rows.map(mapListRow),
    total: Number(s?.total ?? 0),
    summary: {
      totalAmount: Number(s?.totalAmount ?? 0),
      paidAmount: Number(s?.paidAmount ?? 0),
      pendingAmount: Number(s?.pendingAmount ?? 0),
      overdueAmount: Number(s?.overdueAmount ?? 0),
      overdueCount: Number(s?.overdueCount ?? 0),
    },
  };
}

export async function listAccountsReceivableByClientId(
  clientId: string,
  limit = 10,
): Promise<AccountReceivableListItem[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  const client = await getClientById(clientId);
  if (!client) {
    return [];
  }

  const rows = await db
    .select(listSelect)
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, ctx.companyId),
        eq(accountsReceivable.clientId, clientId),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .orderBy(desc(accountsReceivable.competenceDate), desc(accountsReceivable.createdAt))
    .limit(limit);

  return rows.map(mapListRow);
}

export async function listAccountsReceivableByIds(
  ids: string[],
): Promise<AccountReceivableSummary[]> {
  if (ids.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: accountsReceivable.id,
      clientId: accountsReceivable.clientId,
      amount: accountsReceivable.amount,
      paidAmount: accountsReceivable.paidAmount,
      status: accountsReceivable.status,
      dueDate: accountsReceivable.dueDate,
      competenceDate: accountsReceivable.competenceDate,
      description: accountsReceivable.description,
      origin: accountsReceivable.origin,
      nfseStatus: accountsReceivable.nfseStatus,
      boletoProvider: accountsReceivable.boletoProvider,
      nossoNumero: accountsReceivable.nossoNumero,
      billingDocumentsSentAt: accountsReceivable.billingDocumentsSentAt,
    })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, ctx.companyId),
        inArray(accountsReceivable.id, ids),
        isNull(accountsReceivable.archivedAt),
      ),
    );
}

export async function listAccountReceivableIdsByClientIds(
  clientIds: string[],
): Promise<string[]> {
  if (clientIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({ id: accountsReceivable.id })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, ctx.companyId),
        inArray(accountsReceivable.clientId, clientIds),
        isNull(accountsReceivable.archivedAt),
      ),
    );

  return rows.map((row) => row.id);
}

export async function getAccountReceivableById(
  accountReceivableId: string,
): Promise<AccountReceivableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.accountsReceivable.findFirst({
    where: and(
      eq(accountsReceivable.id, accountReceivableId),
      eq(accountsReceivable.companyId, ctx.companyId),
      isNull(accountsReceivable.archivedAt),
    ),
  });

  return row ?? null;
}

export async function findExistingByContractAndCompetence(
  contractId: string,
  competenceDate: Date,
  tx?: DbTransaction,
): Promise<AccountReceivableRecord | null> {
  const ctx = await requireCompanyContext();
  const database = dbOrTx(tx);

  const row = await database.query.accountsReceivable.findFirst({
    where: and(
      eq(accountsReceivable.companyId, ctx.companyId),
      eq(accountsReceivable.contractId, contractId),
      eq(accountsReceivable.competenceDate, competenceDate),
      eq(accountsReceivable.origin, "batch_billing"),
      ne(accountsReceivable.status, "canceled"),
      isNull(accountsReceivable.archivedAt),
    ),
  });

  return row ?? null;
}

export async function listExistingByContractIdsAndCompetence(
  contractIds: string[],
  competenceDate: Date,
  tx?: DbTransaction,
): Promise<Array<{ contractId: string | null; id: string }>> {
  if (contractIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  const database = dbOrTx(tx);

  return database
    .select({
      contractId: accountsReceivable.contractId,
      id: accountsReceivable.id,
    })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, ctx.companyId),
        eq(accountsReceivable.competenceDate, competenceDate),
        eq(accountsReceivable.origin, "batch_billing"),
        inArray(accountsReceivable.contractId, contractIds),
        ne(accountsReceivable.status, "canceled"),
        isNull(accountsReceivable.archivedAt),
      ),
    );
}

export async function hasAccountsReceivableForContract(
  contractId: string,
): Promise<boolean> {
  const ctx = await requireCompanyContext();

  const row = await db
    .select({ total: count() })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, ctx.companyId),
        eq(accountsReceivable.contractId, contractId),
        isNull(accountsReceivable.archivedAt),
      ),
    );

  return (row[0]?.total ?? 0) > 0;
}

export async function createAccountReceivable(
  input: CreateAccountReceivableInput,
  tx?: DbTransaction,
): Promise<AccountReceivableRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:manage")) {
    throw new ForbiddenError();
  }

  const client = await getClientById(input.clientId);
  if (!client) {
    throw new Error("client-not-found");
  }

  if (input.contractId) {
    const contract = await getContractById(input.contractId);
    if (!contract || contract.clientId !== input.clientId) {
      throw new Error("contract-not-found");
    }
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .insert(accountsReceivable)
    .values({
      companyId: ctx.companyId,
      clientId: input.clientId,
      contractId: input.contractId ?? null,
      salesOrderId: input.salesOrderId ?? null,
      serviceOrderId: input.serviceOrderId ?? null,
      billingRunId: input.billingRunId ?? null,
      origin: input.origin ?? "manual",
      installmentNumber: input.installmentNumber ?? null,
      installmentTotal: input.installmentTotal ?? null,
      description: input.description,
      amount: input.amount.toFixed(2),
      competenceDate: input.competenceDate,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      issuerId: input.issuerId ?? null,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      paymentMethod: input.paymentMethod ?? null,
      unconditionalDiscount: (input.unconditionalDiscount ?? 0).toFixed(2),
      notes: input.notes ?? null,
      publicPaymentToken: generatePublicPaymentToken(),
    })
    .returning();

  return row!;
}

export async function createAccountReceivableInternal(
  companyId: string,
  input: CreateAccountReceivableInput,
  tx?: DbTransaction,
): Promise<AccountReceivableRecord> {
  const database = dbOrTx(tx);
  const [row] = await database
    .insert(accountsReceivable)
    .values({
      companyId,
      clientId: input.clientId,
      contractId: input.contractId ?? null,
      salesOrderId: input.salesOrderId ?? null,
      serviceOrderId: input.serviceOrderId ?? null,
      billingRunId: input.billingRunId ?? null,
      origin: input.origin ?? "manual",
      installmentNumber: input.installmentNumber ?? null,
      installmentTotal: input.installmentTotal ?? null,
      description: input.description,
      amount: input.amount.toFixed(2),
      competenceDate: input.competenceDate,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      issuerId: input.issuerId ?? null,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      paymentMethod: input.paymentMethod ?? null,
      unconditionalDiscount: (input.unconditionalDiscount ?? 0).toFixed(2),
      notes: input.notes ?? null,
      publicPaymentToken: generatePublicPaymentToken(),
    })
    .returning();

  return row!;
}

export async function updateAccountReceivable(
  accountReceivableId: string,
  input: AccountReceivableUpdateInput,
  tx?: DbTransaction,
): Promise<AccountReceivableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:manage")) {
    throw new ForbiddenError();
  }

  const existing = await getAccountReceivableById(accountReceivableId);
  if (!existing || existing.status !== "pending") {
    return null;
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsReceivable)
    .set({
      description: input.description,
      amount: input.amount.toFixed(2),
      dueDate: input.dueDate,
      issuerId: input.issuerId !== undefined ? input.issuerId : existing.issuerId,
      issuerServiceProfileId:
        input.issuerServiceProfileId !== undefined
          ? input.issuerServiceProfileId
          : existing.issuerServiceProfileId,
      bankAccountId:
        input.bankAccountId !== undefined ? input.bankAccountId : existing.bankAccountId,
      categoryId: input.categoryId !== undefined ? input.categoryId : existing.categoryId,
      costCenterId:
        input.costCenterId !== undefined ? input.costCenterId : existing.costCenterId,
      paymentMethod:
        input.paymentMethod !== undefined ? input.paymentMethod : existing.paymentMethod,
      unconditionalDiscount:
        input.unconditionalDiscount !== undefined
          ? input.unconditionalDiscount.toFixed(2)
          : existing.unconditionalDiscount,
      notes: input.notes,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsReceivable.id, accountReceivableId),
        eq(accountsReceivable.companyId, ctx.companyId),
        eq(accountsReceivable.status, "pending"),
      ),
    )
    .returning();

  return row ?? null;
}

export async function settleAccountReceivable(
  accountReceivableId: string,
  input: SettleAccountReceivableInput,
  tx?: DbTransaction,
): Promise<AccountReceivableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:manage")) {
    throw new ForbiddenError();
  }

  const existing = await getAccountReceivableById(accountReceivableId);
  if (!existing || existing.status === "paid" || existing.status === "canceled") {
    return null;
  }

  const outcome = computeSettlementOutcome({
    nominalAmount: Number(existing.amount),
    previouslyPaid: Number(existing.paidAmount ?? 0),
    previousInterest: Number(existing.interestAmount ?? 0),
    previousFine: Number(existing.fineAmount ?? 0),
    previousDiscount: Number(existing.discountAmount ?? 0),
    paidNow: input.paidAmount,
    interestAmount: input.interestAmount,
    fineAmount: input.fineAmount,
    discountAmount: input.discountAmount,
  });

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsReceivable)
    .set({
      status: outcome.nextStatus,
      paidAmount: outcome.nextPaidAmount.toFixed(2),
      interestAmount: outcome.nextInterestAmount.toFixed(2),
      fineAmount: outcome.nextFineAmount.toFixed(2),
      discountAmount: outcome.nextDiscountAmount.toFixed(2),
      paymentDate: input.paymentDate,
      paymentMethod: input.paymentMethod,
      bankAccountId: input.bankAccountId ?? existing.bankAccountId,
      notes: input.notes ?? existing.notes,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsReceivable.id, accountReceivableId),
        eq(accountsReceivable.companyId, ctx.companyId),
        or(
          eq(accountsReceivable.status, "pending"),
          eq(accountsReceivable.status, "partially_paid"),
        ),
      ),
    )
    .returning();

  return row ?? null;
}

export const markAccountReceivableAsPaid = settleAccountReceivable;

export async function cancelAccountReceivable(
  accountReceivableId: string,
  tx?: DbTransaction,
): Promise<AccountReceivableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsReceivable)
    .set({
      status: "canceled",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsReceivable.id, accountReceivableId),
        eq(accountsReceivable.companyId, ctx.companyId),
        eq(accountsReceivable.status, "pending"),
      ),
    )
    .returning();

  return row ?? null;
}

export async function sumAmountByBillingRunId(
  billingRunId: string,
  tx?: DbTransaction,
): Promise<string> {
  const ctx = await requireCompanyContext();
  const database = dbOrTx(tx);

  const [row] = await database
    .select({
      total: sql<string>`coalesce(sum(${accountsReceivable.amount}), 0)::text`,
    })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, ctx.companyId),
        eq(accountsReceivable.billingRunId, billingRunId),
      ),
    );

  return row?.total ?? "0";
}

export async function countAccountsReceivableByCompany(): Promise<Map<string, number>> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      companyId: accountsReceivable.companyId,
      total: count(),
    })
    .from(accountsReceivable)
    .groupBy(accountsReceivable.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countAccountsReceivableForCompanyInternal(
  companyId: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(accountsReceivable)
    .where(eq(accountsReceivable.companyId, companyId));

  return Number(row?.total ?? 0);
}

export async function deleteAllAccountsReceivableForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(accountsReceivable).where(eq(accountsReceivable.companyId, companyId));
}

export type PublicServiceOrderPaymentLink = {
  id: string;
  publicPaymentToken: string;
  amount: string;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  dueDate: Date;
};

export async function findPublicPaymentByServiceOrderIdInternal(
  serviceOrderId: string,
  companyId: string,
): Promise<PublicServiceOrderPaymentLink | null> {
  const [row] = await db
    .select({
      id: accountsReceivable.id,
      publicPaymentToken: accountsReceivable.publicPaymentToken,
      amount: accountsReceivable.amount,
      status: accountsReceivable.status,
      dueDate: accountsReceivable.dueDate,
    })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, companyId),
        eq(accountsReceivable.serviceOrderId, serviceOrderId),
        ne(accountsReceivable.status, "canceled"),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .orderBy(desc(accountsReceivable.createdAt))
    .limit(1);

  if (!row || !row.publicPaymentToken) {
    return null;
  }

  return {
    id: row.id,
    publicPaymentToken: row.publicPaymentToken,
    amount: row.amount,
    status: row.status,
    dueDate: row.dueDate,
  };
}
