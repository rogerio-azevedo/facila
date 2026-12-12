import "server-only";

import type { SalesOrderOperationType, SalesOrderStatus } from "@facila/shared";
import { and, count, desc, eq, ilike, isNull, max, or } from "drizzle-orm";

import type {
  SalesOrderInput,
  SalesOrderListQuery,
  SalesOrderUpdateInput,
} from "@/schemas/sales-orders";
import { salesOrderOperationDefaultNatOp } from "@/schemas/sales-orders";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { salesOrders } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type SalesOrderRecord = typeof salesOrders.$inferSelect;

function parseYmdDate(ymd: string | null | undefined): Date | null {
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

export async function listSalesOrders(
  query: SalesOrderListQuery = { q: "", status: "all", operationType: "all" },
  tx?: DbTransaction,
): Promise<{ items: SalesOrderRecord[]; total: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(salesOrders.companyId, ctx.companyId), isNull(salesOrders.archivedAt)];
  if (query.status !== "all") {
    conditions.push(eq(salesOrders.status, query.status));
  }
  if (query.operationType !== "all") {
    conditions.push(eq(salesOrders.operationType, query.operationType));
  }
  if (query.q) {
    const num = Number(query.q.replace(/\D/g, ""));
    const pattern = `%${query.q}%`;
    const searchClauses = [
      ilike(salesOrders.natOp, pattern),
      ilike(salesOrders.notes, pattern),
    ];
    if (Number.isInteger(num) && num > 0) {
      searchClauses.push(eq(salesOrders.orderNumber, num));
    }
    conditions.push(or(...searchClauses)!);
  }

  const where = and(...conditions);

  const [items, totalRows] = await Promise.all([
    dbOrTx(tx)
      .select()
      .from(salesOrders)
      .where(where)
      .orderBy(desc(salesOrders.orderNumber)),
    dbOrTx(tx).select({ total: count() }).from(salesOrders).where(where),
  ]);

  return {
    items,
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function getSalesOrderById(
  id: string,
  tx?: DbTransaction,
): Promise<SalesOrderRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.salesOrders.findFirst({
    where: and(
      eq(salesOrders.id, id),
      eq(salesOrders.companyId, ctx.companyId),
      isNull(salesOrders.archivedAt),
    ),
  });
}

export async function allocateNextSalesOrderNumber(
  companyId: string,
  tx: DbTransaction,
): Promise<number> {
  const [row] = await tx
    .select({ maxNum: max(salesOrders.orderNumber) })
    .from(salesOrders)
    .where(eq(salesOrders.companyId, companyId));

  return Number(row?.maxNum ?? 0) + 1;
}

export async function createDraftSalesOrderInternal(
  companyId: string,
  input: {
    orderNumber: number;
    clientId: string;
    stockLocationId?: string | null;
    operationType: SalesOrderOperationType;
    natOp?: string | null;
    freightMode?: string;
    freightAmount?: number;
    discountAmount: number;
    totalProductsAmount: number;
    totalOrderAmount: number;
    paymentMethod: string;
    installmentsCount: number;
    notes?: string | null;
  },
  tx: DbTransaction,
): Promise<SalesOrderRecord> {
  const natOp =
    input.natOp?.trim() ||
    salesOrderOperationDefaultNatOp[input.operationType];

  const [created] = await tx
    .insert(salesOrders)
    .values({
      companyId,
      orderNumber: input.orderNumber,
      clientId: input.clientId,
      stockLocationId: input.stockLocationId ?? null,
      operationType: input.operationType,
      natOp,
      status: "draft",
      freightMode: input.freightMode ?? "9",
      freightAmount: (input.freightAmount ?? 0).toFixed(2),
      insuranceAmount: "0.00",
      discountAmount: input.discountAmount.toFixed(2),
      otherAmount: "0.00",
      totalProductsAmount: input.totalProductsAmount.toFixed(2),
      totalOrderAmount: input.totalOrderAmount.toFixed(2),
      paymentMethod: input.paymentMethod,
      installmentsCount: input.installmentsCount,
      notes: input.notes ?? null,
    })
    .returning();

  return created!;
}

export async function createSalesOrderRecord(
  input: SalesOrderInput & {
    orderNumber: number;
    serviceOrderId?: string | null;
    totalProductsAmount: number;
    totalOrderAmount: number;
    status?: SalesOrderStatus;
  },
  tx: DbTransaction,
): Promise<SalesOrderRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const natOp =
    input.natOp?.trim() ||
    salesOrderOperationDefaultNatOp[input.operationType as SalesOrderOperationType];

  const [created] = await tx
    .insert(salesOrders)
    .values({
      companyId: ctx.companyId,
      orderNumber: input.orderNumber,
      clientId: input.clientId,
      issuerId: input.issuerId ?? null,
      serviceOrderId: input.serviceOrderId ?? null,
      stockLocationId: input.stockLocationId ?? null,
      operationType: input.operationType,
      natOp,
      status: input.status ?? "draft",
      freightMode: input.freightMode,
      carrierName: input.carrierName ?? null,
      carrierDocument: input.carrierDocument ?? null,
      volumesCount: input.volumesCount ?? null,
      freightAmount: input.freightAmount.toFixed(2),
      insuranceAmount: input.insuranceAmount.toFixed(2),
      discountAmount: input.discountAmount.toFixed(2),
      otherAmount: input.otherAmount.toFixed(2),
      totalProductsAmount: input.totalProductsAmount.toFixed(2),
      totalOrderAmount: input.totalOrderAmount.toFixed(2),
      paymentMethod: input.paymentMethod,
      installmentsCount: input.installmentsCount,
      firstDueDate: parseYmdDate(input.firstDueDate),
      bankAccountId: input.bankAccountId ?? null,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      notes: input.notes ?? null,
      additionalInfo: input.additionalInfo ?? null,
    })
    .returning();

  return created!;
}

export async function updateSalesOrderDetails(
  id: string,
  input: SalesOrderUpdateInput,
  tx: DbTransaction,
): Promise<SalesOrderRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await tx
    .update(salesOrders)
    .set({
      issuerId: input.issuerId ?? null,
      ...(input.natOp?.trim() ? { natOp: input.natOp.trim() } : {}),
      freightMode: input.freightMode,
      carrierName: input.carrierName?.trim() ? input.carrierName.trim() : null,
      carrierDocument: input.carrierDocument?.trim() ? input.carrierDocument.trim() : null,
      volumesCount: input.volumesCount ?? null,
      paymentMethod: input.paymentMethod,
      installmentsCount: input.installmentsCount,
      firstDueDate: parseYmdDate(input.firstDueDate),
      notes: input.notes?.trim() ? input.notes.trim() : null,
      additionalInfo: input.additionalInfo?.trim() ? input.additionalInfo.trim() : null,
      updatedAt: new Date(),
    })
    .where(and(eq(salesOrders.id, id), eq(salesOrders.companyId, ctx.companyId)))
    .returning();

  return updated;
}

export async function updateSalesOrderStatus(
  id: string,
  status: SalesOrderStatus,
  tx: DbTransaction,
): Promise<SalesOrderRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const now = new Date();
  const [updated] = await tx
    .update(salesOrders)
    .set({
      status,
      ...(status === "confirmed" ? { confirmedAt: now } : {}),
      ...(status === "canceled" ? { canceledAt: now } : {}),
      updatedAt: now,
    })
    .where(and(eq(salesOrders.id, id), eq(salesOrders.companyId, ctx.companyId)))
    .returning();

  return updated;
}
