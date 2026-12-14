import "server-only";

import { and, count, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";

import type { BillingCycle } from "@/lib/billing";
import type { ContractInput, ContractListQuery } from "@/schemas/contracts";
import { db, type DbTransaction } from "@/server/db";
import { contracts } from "@/server/db/schema";
import {
  ForbiddenError,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { getClientById } from "@/server/dal/clients";
import { can } from "@/server/policies";

export type ContractListItem = {
  id: string;
  clientId: string;
  name: string;
  originalAmount: string;
  amount: string;
  status: "draft" | "pending_signature" | "active" | "inactive" | "suspended" | "ended";
  dueDay: number;
  billingCycle: BillingCycle;
  autoRenew: boolean;
  hasPenalty: boolean;
  penaltyTerms: string | null;
  paymentMethod: string;
  startDate: Date;
  endDate: Date | null;
  lastReadjustedAt: Date | null;
  fileName: string | null;
  fileUploadedAt: Date | null;
};

export type ContractListResult = {
  items: ContractListItem[];
  total: number;
};

export type ContractRecord = typeof contracts.$inferSelect;

export type ActiveContractForBilling = {
  id: string;
  clientId: string;
  name: string;
  description: string | null;
  amount: string;
  dueDay: number;
  billingCycle: BillingCycle;
  autoRenew: boolean;
  paymentMethod:
    | "pix"
    | "boleto"
    | "transfer"
    | "cash"
    | "credit_card"
    | "debit_card"
    | "other";
  autoEmitNfse: boolean;
  autoEmitBoleto: boolean;
  startDate: Date;
  endDate: Date | null;
  issuerId: string | null;
  issuerServiceProfileId: string | null;
  bankAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
};

export type ContractSummary = {
  id: string;
  name: string;
};

export type ActiveContractPreview = {
  id: string;
  name: string;
  amount: string;
  billingCycle: BillingCycle;
  dueDay: number;
};

export type ActiveContractStats = {
  clientId: string;
  activeCount: number;
  monthlyAmount: string;
  contracts: ActiveContractPreview[];
};

export type ContractFileMetaInput = {
  fileKey: string;
  fileName: string;
  fileSize: number;
  fileMime: string;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function buildListWhere(companyId: string, query: ContractListQuery) {
  const conditions = [eq(contracts.companyId, companyId), isNull(contracts.archivedAt)];

  if (query.status) {
    conditions.push(eq(contracts.status, query.status));
  }

  if (query.hasPenalty === "yes") {
    conditions.push(eq(contracts.hasPenalty, true));
  } else if (query.hasPenalty === "no") {
    conditions.push(eq(contracts.hasPenalty, false));
  }

  if (query.clientId) {
    conditions.push(eq(contracts.clientId, query.clientId));
  }

  if (query.q) {
    conditions.push(
      or(
        ilike(contracts.name, `%${query.q}%`),
        ilike(contracts.description, `%${query.q}%`),
        ilike(contracts.penaltyTerms, `%${query.q}%`),
      )!,
    );
  }

  return and(...conditions);
}

const contractListSelect = {
  id: contracts.id,
  clientId: contracts.clientId,
  name: contracts.name,
  originalAmount: contracts.originalAmount,
  amount: contracts.amount,
  status: contracts.status,
  dueDay: contracts.dueDay,
  billingCycle: contracts.billingCycle,
  autoRenew: contracts.autoRenew,
  hasPenalty: contracts.hasPenalty,
  penaltyTerms: contracts.penaltyTerms,
  paymentMethod: contracts.paymentMethod,
  startDate: contracts.startDate,
  endDate: contracts.endDate,
  lastReadjustedAt: contracts.lastReadjustedAt,
  fileName: contracts.fileName,
  fileUploadedAt: contracts.fileUploadedAt,
};

function mapContractListRow(
  row: Omit<ContractListItem, "billingCycle"> & { billingCycle: string },
): ContractListItem {
  return {
    ...row,
    billingCycle: row.billingCycle as BillingCycle,
  };
}

const contractBillingSelect = {
  id: contracts.id,
  clientId: contracts.clientId,
  name: contracts.name,
  description: contracts.description,
  amount: contracts.amount,
  dueDay: contracts.dueDay,
  billingCycle: contracts.billingCycle,
  autoRenew: contracts.autoRenew,
  paymentMethod: contracts.paymentMethod,
  autoEmitNfse: contracts.autoEmitNfse,
  autoEmitBoleto: contracts.autoEmitBoleto,
  startDate: contracts.startDate,
  endDate: contracts.endDate,
  issuerId: contracts.issuerId,
  issuerServiceProfileId: contracts.issuerServiceProfileId,
  bankAccountId: contracts.bankAccountId,
  categoryId: contracts.categoryId,
  costCenterId: contracts.costCenterId,
};

function mapContractBillingRow(
  row: Omit<ActiveContractForBilling, "billingCycle" | "paymentMethod"> & {
    billingCycle: string;
    paymentMethod: string;
  },
): ActiveContractForBilling {
  return {
    ...row,
    billingCycle: row.billingCycle as BillingCycle,
    paymentMethod: row.paymentMethod as ActiveContractForBilling["paymentMethod"],
  };
}

export async function listContracts(query: ContractListQuery): Promise<ContractListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const where = buildListWhere(ctx.companyId, query);
  const offset = (query.page - 1) * query.pageSize;

  const [countRow, rows] = await Promise.all([
    db.select({ total: count() }).from(contracts).where(where),
    db
      .select(contractListSelect)
      .from(contracts)
      .where(where)
      .orderBy(desc(contracts.createdAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    items: rows.map(mapContractListRow),
    total: countRow[0]?.total ?? 0,
  };
}

export async function listContractsByClientId(clientId: string): Promise<ContractListItem[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const client = await getClientById(clientId);
  if (!client) {
    return [];
  }

  const rows = await db
    .select(contractListSelect)
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, ctx.companyId),
        eq(contracts.clientId, clientId),
        isNull(contracts.archivedAt),
      ),
    )
    .orderBy(desc(contracts.createdAt));

  return rows.map(mapContractListRow);
}

export async function listActiveContractStatsByClientIds(
  clientIds: string[],
): Promise<ActiveContractStats[]> {
  if (clientIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      id: contracts.id,
      clientId: contracts.clientId,
      name: contracts.name,
      amount: contracts.amount,
      billingCycle: contracts.billingCycle,
      dueDay: contracts.dueDay,
    })
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, ctx.companyId),
        eq(contracts.status, "active"),
        isNull(contracts.archivedAt),
        inArray(contracts.clientId, clientIds),
      ),
    )
    .orderBy(desc(contracts.createdAt));

  const grouped = new Map<
    string,
    { amountCents: number; contracts: ActiveContractPreview[] }
  >();

  for (const row of rows) {
    const current = grouped.get(row.clientId) ?? { amountCents: 0, contracts: [] };
    current.amountCents += Math.round(Number(row.amount) * 100);
    current.contracts.push({
      id: row.id,
      name: row.name,
      amount: row.amount,
      billingCycle: row.billingCycle as BillingCycle,
      dueDay: row.dueDay,
    });
    grouped.set(row.clientId, current);
  }

  return Array.from(grouped, ([clientId, entry]) => ({
    clientId,
    activeCount: entry.contracts.length,
    monthlyAmount: (entry.amountCents / 100).toFixed(2),
    contracts: entry.contracts,
  }));
}

export async function listActiveContractsForBilling(): Promise<ActiveContractForBilling[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select(contractBillingSelect)
    .from(contracts)
    .where(
      and(
        eq(contracts.companyId, ctx.companyId),
        eq(contracts.status, "active"),
        isNull(contracts.archivedAt),
      ),
    )
    .orderBy(contracts.name);

  return rows.map(mapContractBillingRow);
}

export async function listContractOptions(): Promise<ActiveContractForBilling[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select(contractBillingSelect)
    .from(contracts)
    .where(and(eq(contracts.companyId, ctx.companyId), isNull(contracts.archivedAt)))
    .orderBy(contracts.name);

  return rows.map(mapContractBillingRow);
}

export async function listContractSummariesByIds(
  contractIds: string[],
): Promise<ContractSummary[]> {
  if (contractIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: contracts.id,
      name: contracts.name,
    })
    .from(contracts)
    .where(and(eq(contracts.companyId, ctx.companyId), inArray(contracts.id, contractIds)));
}

export async function listContractIdsByNameSearch(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({ id: contracts.id })
    .from(contracts)
    .where(and(eq(contracts.companyId, ctx.companyId), ilike(contracts.name, `%${trimmed}%`)));

  return rows.map((row) => row.id);
}

export async function getContractById(contractId: string): Promise<ContractRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.contracts.findFirst({
    where: and(
      eq(contracts.id, contractId),
      eq(contracts.companyId, ctx.companyId),
      isNull(contracts.archivedAt),
    ),
  });

  return row ?? null;
}

export async function createContract(
  input: ContractInput,
  tx?: DbTransaction,
): Promise<ContractRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }

  const client = await getClientById(input.clientId);
  if (!client) {
    throw new Error("client-not-found");
  }

  const database = dbOrTx(tx);
  const initialAmount = input.originalAmount.toFixed(2);

  const [row] = await database
    .insert(contracts)
    .values({
      companyId: ctx.companyId,
      clientId: input.clientId,
      name: input.name,
      description: input.description,
      originalAmount: initialAmount,
      amount: initialAmount,
      startDate: input.startDate,
      endDate: input.endDate,
      termMonths: input.termMonths,
      dueDay: input.dueDay,
      billingCycle: input.billingCycle,
      autoRenew: input.autoRenew,
      hasPenalty: input.hasPenalty,
      penaltyTerms: input.hasPenalty ? (input.penaltyTerms ?? null) : null,
      readjustmentIndex: input.readjustmentIndex,
      readjustmentMonth: input.readjustmentMonth,
      status: input.status,
      paymentMethod: input.paymentMethod,
      autoEmitNfse: input.autoEmitNfse,
      autoEmitBoleto: input.autoEmitBoleto,
      issuerId: input.issuerId ?? null,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      issRetainedOverride: input.issRetainedOverride ?? null,
      irrfRetainedOverride: input.irrfRetainedOverride ?? null,
      csrfRetainedOverride: input.csrfRetainedOverride ?? null,
      inssRetainedOverride: input.inssRetainedOverride ?? null,
    })
    .returning();

  return row;
}

export async function updateContract(
  contractId: string,
  input: ContractInput,
  options?: { preserveAmounts?: boolean; tx?: DbTransaction },
): Promise<ContractRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }

  const client = await getClientById(input.clientId);
  if (!client) {
    throw new Error("client-not-found");
  }

  const database = dbOrTx(options?.tx);
  const initialAmount = input.originalAmount.toFixed(2);

  const [row] = await database
    .update(contracts)
    .set({
      clientId: input.clientId,
      name: input.name,
      description: input.description,
      ...(options?.preserveAmounts
        ? {}
        : {
            originalAmount: initialAmount,
            amount: initialAmount,
          }),
      startDate: input.startDate,
      endDate: input.endDate,
      termMonths: input.termMonths,
      dueDay: input.dueDay,
      billingCycle: input.billingCycle,
      autoRenew: input.autoRenew,
      hasPenalty: input.hasPenalty,
      penaltyTerms: input.hasPenalty ? (input.penaltyTerms ?? null) : null,
      readjustmentIndex: input.readjustmentIndex,
      readjustmentMonth: input.readjustmentMonth,
      status: input.status,
      paymentMethod: input.paymentMethod,
      autoEmitNfse: input.autoEmitNfse,
      autoEmitBoleto: input.autoEmitBoleto,
      issuerId: input.issuerId ?? null,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      issRetainedOverride: input.issRetainedOverride ?? null,
      irrfRetainedOverride: input.irrfRetainedOverride ?? null,
      csrfRetainedOverride: input.csrfRetainedOverride ?? null,
      inssRetainedOverride: input.inssRetainedOverride ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(contracts.id, contractId), eq(contracts.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function updateContractAmountAfterReadjustment(
  contractId: string,
  data: { amount: string; lastReadjustedAt: Date | null },
  tx?: DbTransaction,
): Promise<ContractRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(contracts)
    .set({
      amount: data.amount,
      lastReadjustedAt: data.lastReadjustedAt,
      updatedAt: new Date(),
    })
    .where(and(eq(contracts.id, contractId), eq(contracts.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function deleteContract(
  contractId: string,
  tx?: DbTransaction,
): Promise<ContractRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .delete(contracts)
    .where(and(eq(contracts.id, contractId), eq(contracts.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function updateContractFileMeta(
  contractId: string,
  meta: ContractFileMetaInput,
  tx?: DbTransaction,
): Promise<ContractRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(contracts)
    .set({
      fileKey: meta.fileKey,
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      fileMime: meta.fileMime,
      fileUploadedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(contracts.id, contractId), eq(contracts.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function clearContractFileMeta(
  contractId: string,
  tx?: DbTransaction,
): Promise<ContractRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(contracts)
    .set({
      fileKey: null,
      fileName: null,
      fileSize: null,
      fileMime: null,
      fileUploadedAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(contracts.id, contractId), eq(contracts.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function countContractsByCompany(): Promise<Map<string, number>> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      companyId: contracts.companyId,
      total: count(),
    })
    .from(contracts)
    .groupBy(contracts.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countContractsForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(contracts)
    .where(eq(contracts.companyId, companyId));

  return Number(row?.total ?? 0);
}

export async function deleteAllContractsForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(contracts).where(eq(contracts.companyId, companyId));
}

export async function getContractByIdInternal(
  contractId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ContractRecord | null> {
  const row = await dbOrTx(tx).query.contracts.findFirst({
    where: and(
      eq(contracts.id, contractId),
      eq(contracts.companyId, companyId),
      isNull(contracts.archivedAt),
    ),
  });
  return row ?? null;
}

export async function updateContractDocumentLinkInternal(
  companyId: string,
  contractId: string,
  data: {
    status?: "draft" | "pending_signature" | "active" | "inactive" | "suspended" | "ended";
    activeDocumentId?: string | null;
    fileKey?: string | null;
    fileName?: string | null;
    fileSize?: number | null;
    fileMime?: string | null;
    fileUploadedAt?: Date | null;
  },
  tx?: DbTransaction,
): Promise<ContractRecord | null> {
  const [row] = await dbOrTx(tx)
    .update(contracts)
    .set({
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.activeDocumentId !== undefined ? { activeDocumentId: data.activeDocumentId } : {}),
      ...(data.fileKey !== undefined ? { fileKey: data.fileKey } : {}),
      ...(data.fileName !== undefined ? { fileName: data.fileName } : {}),
      ...(data.fileSize !== undefined ? { fileSize: data.fileSize } : {}),
      ...(data.fileMime !== undefined ? { fileMime: data.fileMime } : {}),
      ...(data.fileUploadedAt !== undefined ? { fileUploadedAt: data.fileUploadedAt } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(contracts.id, contractId), eq(contracts.companyId, companyId)))
    .returning();
  return row ?? null;
}
