import "server-only";

import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";

import { computeSettlementOutcome, parseCompetenceMonth } from "@/lib/billing";
import type {
  AccountPayableListQuery,
  AccountPayableUpdateInput,
  SettleAccountPayableInput,
} from "@/schemas/accounts-payable";
import { db, type DbTransaction } from "@/server/db";
import { accountsPayable } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type AccountPayableStatus = "pending" | "partially_paid" | "paid" | "canceled";
export type AccountPayablePaymentMethod =
  | "pix"
  | "boleto"
  | "transfer"
  | "cash"
  | "credit_card"
  | "debit_card"
  | "other";

export type AccountPayableRecord = typeof accountsPayable.$inferSelect;

export type AccountPayableListItem = {
  id: string;
  supplierId: string | null;
  bankAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
  recurrenceGroupId: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
  description: string;
  amount: string;
  paidAmount: string | null;
  interestAmount: string;
  fineAmount: string;
  discountAmount: string;
  competenceDate: Date;
  issueDate: Date;
  dueDate: Date;
  status: AccountPayableStatus;
  paymentDate: Date | null;
  paymentMethod: AccountPayablePaymentMethod | null;
  documentNumber: string | null;
  attachmentFilename: string | null;
};

export type AccountPayableKpiSummary = {
  totalAmount: number;
  paidAmount: number;
  pendingAmount: number;
  overdueAmount: number;
  overdueCount: number;
};

export type AccountPayableListResult = {
  items: AccountPayableListItem[];
  total: number;
  summary: AccountPayableKpiSummary;
};

export type CreateAccountPayableData = {
  supplierId?: string | null;
  bankAccountId?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
  recurrenceGroupId?: string | null;
  installmentNumber?: number | null;
  installmentTotal?: number | null;
  description: string;
  amount: number;
  competenceDate: Date;
  issueDate: Date;
  dueDate: Date;
  paymentMethod?: AccountPayablePaymentMethod | null;
  barcode?: string | null;
  documentNumber?: string | null;
  notes?: string | null;
  createdByUserId?: string | null;
};

export type AccountPayableAttachmentMetaInput = {
  attachmentKey: string;
  attachmentFilename: string;
  attachmentMime: string;
  attachmentSize: number;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function getTodayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

const listSelect = {
  id: accountsPayable.id,
  supplierId: accountsPayable.supplierId,
  bankAccountId: accountsPayable.bankAccountId,
  categoryId: accountsPayable.categoryId,
  costCenterId: accountsPayable.costCenterId,
  recurrenceGroupId: accountsPayable.recurrenceGroupId,
  installmentNumber: accountsPayable.installmentNumber,
  installmentTotal: accountsPayable.installmentTotal,
  description: accountsPayable.description,
  amount: accountsPayable.amount,
  paidAmount: accountsPayable.paidAmount,
  interestAmount: accountsPayable.interestAmount,
  fineAmount: accountsPayable.fineAmount,
  discountAmount: accountsPayable.discountAmount,
  competenceDate: accountsPayable.competenceDate,
  issueDate: accountsPayable.issueDate,
  dueDate: accountsPayable.dueDate,
  status: accountsPayable.status,
  paymentDate: accountsPayable.paymentDate,
  paymentMethod: accountsPayable.paymentMethod,
  documentNumber: accountsPayable.documentNumber,
  attachmentFilename: accountsPayable.attachmentFilename,
};

function mapListRow(
  row: Omit<AccountPayableListItem, "status" | "paymentMethod"> & {
    status: string;
    paymentMethod: string | null;
  },
): AccountPayableListItem {
  return {
    ...row,
    status: row.status as AccountPayableStatus,
    paymentMethod: row.paymentMethod as AccountPayablePaymentMethod | null,
  };
}

function buildListWhere(
  companyId: string,
  query: AccountPayableListQuery,
  supplierIds?: string[],
) {
  const conditions = [
    eq(accountsPayable.companyId, companyId),
    isNull(accountsPayable.archivedAt),
  ];

  if (query.supplierId) {
    conditions.push(eq(accountsPayable.supplierId, query.supplierId));
  }

  if (query.categoryId) {
    conditions.push(eq(accountsPayable.categoryId, query.categoryId));
  }

  if (query.dueMonth) {
    const start = parseCompetenceMonth(query.dueMonth);
    const end = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    );
    conditions.push(gte(accountsPayable.dueDate, start));
    conditions.push(lte(accountsPayable.dueDate, end));
  }

  if (query.status === "overdue") {
    const todayUtc = getTodayUtc();
    conditions.push(
      or(
        eq(accountsPayable.status, "pending"),
        eq(accountsPayable.status, "partially_paid"),
      )!,
    );
    conditions.push(lt(accountsPayable.dueDate, todayUtc));
  } else if (query.status) {
    conditions.push(eq(accountsPayable.status, query.status));
  }

  if (query.q) {
    const term = `%${query.q}%`;
    const searchClauses = [
      ilike(accountsPayable.description, term),
      ilike(accountsPayable.documentNumber, term),
      ilike(accountsPayable.barcode, term),
    ];
    if (supplierIds && supplierIds.length > 0) {
      searchClauses.push(inArray(accountsPayable.supplierId, supplierIds));
    }
    conditions.push(or(...searchClauses)!);
  }

  return and(...conditions);
}

export async function listAccountsPayable(
  query: AccountPayableListQuery,
  options?: { supplierIds?: string[] },
): Promise<AccountPayableListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:read")) {
    throw new ForbiddenError();
  }

  const where = buildListWhere(ctx.companyId, query, options?.supplierIds);
  const offset = (query.page - 1) * query.pageSize;
  const todayStr = getTodayUtc().toISOString().slice(0, 10);

  const [summaryRows, rows] = await Promise.all([
    db
      .select({
        total: count(),
        totalAmount: sql<string>`coalesce(sum(case when ${accountsPayable.status} <> 'canceled' then ${accountsPayable.amount} else 0 end), 0)::text`,
        paidAmount: sql<string>`coalesce(sum(case when ${accountsPayable.status} in ('paid', 'partially_paid') then coalesce(${accountsPayable.paidAmount}, ${accountsPayable.amount}) else 0 end), 0)::text`,
        pendingAmount: sql<string>`coalesce(sum(case when ${accountsPayable.status} in ('pending', 'partially_paid') then greatest(${accountsPayable.amount} - coalesce(${accountsPayable.paidAmount}, 0), 0) else 0 end), 0)::text`,
        overdueAmount: sql<string>`coalesce(sum(case when ${accountsPayable.status} in ('pending', 'partially_paid') and ${accountsPayable.dueDate} < ${todayStr}::date then greatest(${accountsPayable.amount} - coalesce(${accountsPayable.paidAmount}, 0), 0) else 0 end), 0)::text`,
        overdueCount: sql<number>`count(*) filter (where ${accountsPayable.status} in ('pending', 'partially_paid') and ${accountsPayable.dueDate} < ${todayStr}::date)::int`,
      })
      .from(accountsPayable)
      .where(where),
    db
      .select(listSelect)
      .from(accountsPayable)
      .where(where)
      .orderBy(asc(accountsPayable.dueDate), desc(accountsPayable.createdAt))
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

export async function getAccountPayableById(
  accountPayableId: string,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:read")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .select()
    .from(accountsPayable)
    .where(
      and(
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .limit(1);

  return row ?? null;
}

export async function listAccountsPayableByRecurrenceGroup(
  recurrenceGroupId: string,
): Promise<AccountPayableListItem[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select(listSelect)
    .from(accountsPayable)
    .where(
      and(
        eq(accountsPayable.companyId, ctx.companyId),
        eq(accountsPayable.recurrenceGroupId, recurrenceGroupId),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .orderBy(asc(accountsPayable.installmentNumber), asc(accountsPayable.dueDate));

  return rows.map(mapListRow);
}

export async function createAccountPayable(
  input: CreateAccountPayableData,
  tx?: DbTransaction,
): Promise<AccountPayableRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .insert(accountsPayable)
    .values({
      companyId: ctx.companyId,
      supplierId: input.supplierId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      recurrenceGroupId: input.recurrenceGroupId ?? null,
      installmentNumber: input.installmentNumber ?? null,
      installmentTotal: input.installmentTotal ?? null,
      description: input.description,
      amount: input.amount.toFixed(2),
      competenceDate: input.competenceDate,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      status: "pending",
      paymentMethod: input.paymentMethod ?? null,
      barcode: input.barcode ?? null,
      documentNumber: input.documentNumber ?? null,
      notes: input.notes ?? null,
      createdByUserId: input.createdByUserId ?? ctx.userId,
    })
    .returning();

  return row!;
}

export async function updateAccountPayable(
  accountPayableId: string,
  input: AccountPayableUpdateInput,
  tx?: DbTransaction,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const existing = await getAccountPayableById(accountPayableId);
  if (!existing || existing.status !== "pending") {
    return null;
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsPayable)
    .set({
      supplierId: input.supplierId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      description: input.description,
      amount: input.amount.toFixed(2),
      competenceDate: input.competenceDate,
      dueDate: input.dueDate,
      paymentMethod: input.paymentMethod ?? null,
      barcode: input.barcode ?? null,
      documentNumber: input.documentNumber ?? null,
      notes: input.notes ?? null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        eq(accountsPayable.status, "pending"),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function settleAccountPayable(
  accountPayableId: string,
  input: SettleAccountPayableInput,
  tx?: DbTransaction,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const existing = await getAccountPayableById(accountPayableId);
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
    .update(accountsPayable)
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
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        or(
          eq(accountsPayable.status, "pending"),
          eq(accountsPayable.status, "partially_paid"),
        ),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function cancelAccountPayable(
  accountPayableId: string,
  tx?: DbTransaction,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsPayable)
    .set({
      status: "canceled",
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        eq(accountsPayable.status, "pending"),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function archiveAccountPayable(
  accountPayableId: string,
  tx?: DbTransaction,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsPayable)
    .set({
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function updateAccountPayableAttachmentMeta(
  accountPayableId: string,
  meta: AccountPayableAttachmentMetaInput,
  tx?: DbTransaction,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsPayable)
    .set({
      attachmentKey: meta.attachmentKey,
      attachmentFilename: meta.attachmentFilename,
      attachmentMime: meta.attachmentMime,
      attachmentSize: meta.attachmentSize,
      attachmentUploadedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function clearAccountPayableAttachmentMeta(
  accountPayableId: string,
  tx?: DbTransaction,
): Promise<AccountPayableRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-payable:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(accountsPayable)
    .set({
      attachmentKey: null,
      attachmentFilename: null,
      attachmentMime: null,
      attachmentSize: null,
      attachmentUploadedAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsPayable.id, accountPayableId),
        eq(accountsPayable.companyId, ctx.companyId),
        isNull(accountsPayable.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function countAccountsPayableForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(accountsPayable)
    .where(eq(accountsPayable.companyId, companyId));

  return Number(row?.total ?? 0);
}

export async function deleteAllAccountsPayableForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(accountsPayable).where(eq(accountsPayable.companyId, companyId));
}
