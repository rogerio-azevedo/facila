import "server-only";

import { and, count, desc, eq, gte, inArray, lt, lte, or, sql } from "drizzle-orm";

import type { ServiceInvoiceListQuery } from "@/schemas/service-invoices";
import { db, type DbTransaction } from "@/server/db";
import { accountsReceivable, serviceInvoices } from "@/server/db/schema";
import {
  ForbiddenError,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { can } from "@/server/policies";

export type ServiceInvoiceRecord = typeof serviceInvoices.$inferSelect;

export type ServiceInvoiceListItem = {
  id: string;
  issuerId: string;
  signedByIssuerId: string | null;
  signedByProxyCertificateId: string | null;
  accountReceivableId: string;
  dpsSeries: string;
  dpsNumber: number;
  environment: ServiceInvoiceRecord["environment"];
  status: ServiceInvoiceRecord["status"];
  accessKey: string | null;
  authorizedAt: Date | null;
  createdAt: Date;
};

export type ServiceInvoiceListResult = {
  items: ServiceInvoiceListItem[];
  total: number;
};

export type CreateServiceInvoiceInput = {
  companyId: string;
  issuerId: string;
  signedByIssuerId?: string | null;
  signedByProxyCertificateId?: string | null;
  emittedByUserId?: string | null;
  accountReceivableId: string;
  issuerServiceProfileId?: string | null;
  dpsSeries: string;
  dpsNumber: number;
  dpsId?: string | null;
  environment: "homologacao" | "producao";
  layout?: "nt004" | "nt009";
};

export type UpdateServiceInvoiceInput = Partial<{
  status: ServiceInvoiceRecord["status"];
  dpsId: string | null;
  layout: string | null;
  accessKey: string | null;
  dpsXmlKey: string | null;
  nfseXmlKey: string | null;
  danfseKey: string | null;
  vServ: string | null;
  vBcIss: string | null;
  pAliqIss: string | null;
  vIss: string | null;
  vRetIss: string | null;
  vRetIrrf: string | null;
  vRetCsll: string | null;
  vRetCp: string | null;
  vLiq: string | null;
  vBcIbsCbs: string | null;
  vIbsUf: string | null;
  vIbsMun: string | null;
  vCbs: string | null;
  vCredPresIbs: string | null;
  vCredPresCbs: string | null;
  vDifIbsCbs: string | null;
  ibsCbsCst: string | null;
  cClassTrib: string | null;
  cIndOp: string | null;
  rejectionReason: string | null;
  authorizedAt: Date | null;
  canceledAt: Date | null;
  cancelReason: string | null;
}>;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function createServiceInvoice(
  input: CreateServiceInvoiceInput,
  tx?: DbTransaction,
): Promise<ServiceInvoiceRecord> {
  const database = dbOrTx(tx);

  const [row] = await database
    .insert(serviceInvoices)
    .values({
      companyId: input.companyId,
      issuerId: input.issuerId,
      signedByIssuerId: input.signedByIssuerId ?? null,
      signedByProxyCertificateId: input.signedByProxyCertificateId ?? null,
      emittedByUserId: input.emittedByUserId ?? null,
      accountReceivableId: input.accountReceivableId,
      issuerServiceProfileId: input.issuerServiceProfileId ?? null,
      dpsSeries: input.dpsSeries,
      dpsNumber: input.dpsNumber,
      dpsId: input.dpsId ?? null,
      environment: input.environment,
      layout: input.layout ?? null,
      status: "pending",
    })
    .returning();

  return row!;
}

export async function updateServiceInvoice(
  id: string,
  input: UpdateServiceInvoiceInput,
  tx?: DbTransaction,
): Promise<ServiceInvoiceRecord | null> {
  const database = dbOrTx(tx);

  const [row] = await database
    .update(serviceInvoices)
    .set({
      ...input,
      updatedAt: new Date(),
    })
    .where(eq(serviceInvoices.id, id))
    .returning();

  return row ?? null;
}

export async function deleteServiceInvoice(id: string, tx?: DbTransaction): Promise<void> {
  const database = dbOrTx(tx);
  await database.delete(serviceInvoices).where(eq(serviceInvoices.id, id));
}

function buildListWhere(
  companyId: string,
  query: ServiceInvoiceListQuery,
  accountReceivableIds?: string[],
) {
  const conditions = [eq(serviceInvoices.companyId, companyId)];

  if (query.status) {
    conditions.push(eq(serviceInvoices.status, query.status));
  }

  if (query.environment) {
    conditions.push(eq(serviceInvoices.environment, query.environment));
  }

  if (query.issuerId) {
    conditions.push(eq(serviceInvoices.issuerId, query.issuerId));
  }

  if (accountReceivableIds) {
    conditions.push(inArray(serviceInvoices.accountReceivableId, accountReceivableIds));
  }

  return and(...conditions);
}

export async function listServiceInvoices(
  query: ServiceInvoiceListQuery,
  options?: { accountReceivableIds?: string[] },
): Promise<ServiceInvoiceListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  if (options?.accountReceivableIds && options.accountReceivableIds.length === 0) {
    return { items: [], total: 0 };
  }

  const where = buildListWhere(ctx.companyId, query, options?.accountReceivableIds);
  const offset = (query.page - 1) * query.pageSize;

  const [countRow, rows] = await Promise.all([
    db.select({ total: count() }).from(serviceInvoices).where(where),
    db
      .select({
        id: serviceInvoices.id,
        issuerId: serviceInvoices.issuerId,
        signedByIssuerId: serviceInvoices.signedByIssuerId,
        signedByProxyCertificateId: serviceInvoices.signedByProxyCertificateId,
        accountReceivableId: serviceInvoices.accountReceivableId,
        dpsSeries: serviceInvoices.dpsSeries,
        dpsNumber: serviceInvoices.dpsNumber,
        environment: serviceInvoices.environment,
        status: serviceInvoices.status,
        accessKey: serviceInvoices.accessKey,
        authorizedAt: serviceInvoices.authorizedAt,
        createdAt: serviceInvoices.createdAt,
      })
      .from(serviceInvoices)
      .where(where)
      .orderBy(desc(serviceInvoices.createdAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    items: rows,
    total: countRow[0]?.total ?? 0,
  };
}

export async function getServiceInvoiceById(id: string): Promise<ServiceInvoiceRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.serviceInvoices.findFirst({
    where: and(eq(serviceInvoices.id, id), eq(serviceInvoices.companyId, ctx.companyId)),
  });

  return row ?? null;
}

export async function getActiveServiceInvoiceForAccountReceivable(
  accountReceivableId: string,
): Promise<ServiceInvoiceRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.serviceInvoices.findFirst({
    where: and(
      eq(serviceInvoices.companyId, ctx.companyId),
      eq(serviceInvoices.accountReceivableId, accountReceivableId),
      eq(serviceInvoices.status, "authorized"),
    ),
    orderBy: [desc(serviceInvoices.createdAt)],
  });

  return row ?? null;
}

export async function listServiceInvoicesByAccountReceivable(
  accountReceivableId: string,
): Promise<ServiceInvoiceRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  return db.query.serviceInvoices.findMany({
    where: and(
      eq(serviceInvoices.companyId, ctx.companyId),
      eq(serviceInvoices.accountReceivableId, accountReceivableId),
    ),
    orderBy: [desc(serviceInvoices.createdAt)],
  });
}

export const NFSE_PERSIST_FAILED_PREFIX = "PERSIST_FAILED:";

export function buildPersistFailedReason(payload: Record<string, unknown>) {
  return `${NFSE_PERSIST_FAILED_PREFIX}${JSON.stringify(payload)}`;
}

export function parsePersistFailedReason(reason: string | null | undefined) {
  if (!reason?.startsWith(NFSE_PERSIST_FAILED_PREFIX)) {
    return null;
  }

  try {
    return JSON.parse(reason.slice(NFSE_PERSIST_FAILED_PREFIX.length)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function countServiceInvoicesByCompany(): Promise<Map<string, number>> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      companyId: serviceInvoices.companyId,
      total: count(),
    })
    .from(serviceInvoices)
    .groupBy(serviceInvoices.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countServiceInvoicesForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(serviceInvoices)
    .where(eq(serviceInvoices.companyId, companyId));

  return Number(row?.total ?? 0);
}

export async function deleteAllServiceInvoicesForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(serviceInvoices).where(eq(serviceInvoices.companyId, companyId));
}

export async function getServiceInvoiceByIdInternal(
  id: string,
): Promise<ServiceInvoiceRecord | null> {
  const row = await db.query.serviceInvoices.findFirst({
    where: eq(serviceInvoices.id, id),
  });

  return row ?? null;
}

export async function listPendingReconciliationInvoicesInternal(options?: {
  stalePendingBefore?: Date;
  limit?: number;
}): Promise<ServiceInvoiceRecord[]> {
  const staleBefore = options?.stalePendingBefore ?? new Date(Date.now() - 5 * 60 * 1000);
  const limit = options?.limit ?? 50;

  return db.query.serviceInvoices.findMany({
    where: or(
      eq(serviceInvoices.status, "pending_retry"),
      and(eq(serviceInvoices.status, "pending"), lte(serviceInvoices.updatedAt, staleBefore)),
    ),
    orderBy: [desc(serviceInvoices.updatedAt)],
    limit,
  });
}

/**
 * Soma o faturamento bruto (produção) das NFS-e autorizadas de um emissor no ano-calendário.
 * Usado para o termômetro do teto anual do MEI (R$ 81.000/ano).
 */
export async function getIssuerAnnualAuthorizedRevenue(
  issuerId: string,
  year: number = new Date().getFullYear(),
): Promise<{ totalAmount: number; invoiceCount: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const startOfYear = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
  const startOfNextYear = new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0));

  const [row] = await db
    .select({
      totalAmount: sql<string>`coalesce(sum(coalesce(${serviceInvoices.vServ}, ${accountsReceivable.amount})), 0)::text`,
      invoiceCount: count(),
    })
    .from(serviceInvoices)
    .leftJoin(accountsReceivable, eq(serviceInvoices.accountReceivableId, accountsReceivable.id))
    .where(
      and(
        eq(serviceInvoices.companyId, ctx.companyId),
        eq(serviceInvoices.issuerId, issuerId),
        eq(serviceInvoices.status, "authorized"),
        eq(serviceInvoices.environment, "producao"),
        gte(sql`coalesce(${serviceInvoices.authorizedAt}, ${serviceInvoices.createdAt})`, startOfYear),
        lt(sql`coalesce(${serviceInvoices.authorizedAt}, ${serviceInvoices.createdAt})`, startOfNextYear),
      ),
    );

  return {
    totalAmount: Number(row?.totalAmount ?? 0),
    invoiceCount: Number(row?.invoiceCount ?? 0),
  };
}
