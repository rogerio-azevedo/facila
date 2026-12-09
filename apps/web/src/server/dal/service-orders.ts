import "server-only";

import type { CompanyRole } from "@facila/shared";

import crypto from "node:crypto";
import type { ServiceOrderPriority, ServiceOrderStatus } from "@facila/shared";
import { and, count, desc, eq, gte, ilike, isNull, or } from "drizzle-orm";

import type { ServiceOrderListQuery } from "@/schemas/service-orders";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { serviceOrders } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceOrderRecord = typeof serviceOrders.$inferSelect;

export async function listServiceOrders(
  query: ServiceOrderListQuery = {
    q: "",
    status: "all",
    priority: "all",
    technicianId: "",
    view: "list",
  },
  tx?: DbTransaction,
): Promise<{ items: ServiceOrderRecord[]; total: number }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(serviceOrders.companyId, ctx.companyId), isNull(serviceOrders.archivedAt)];

  // Técnico vê apenas suas próprias OS atribuídas
  if (ctx.role === "technician") {
    conditions.push(eq(serviceOrders.assignedTechnicianId, ctx.userId));
  } else if (query.technicianId) {
    if (query.technicianId === "unassigned") {
      conditions.push(isNull(serviceOrders.assignedTechnicianId));
    } else {
      conditions.push(eq(serviceOrders.assignedTechnicianId, query.technicianId));
    }
  }

  if (query.status !== "all") {
    conditions.push(eq(serviceOrders.status, query.status));
  }
  if (query.priority !== "all") {
    conditions.push(eq(serviceOrders.priority, query.priority));
  }
  if (query.q) {
    const pattern = `%${query.q}%`;
    conditions.push(
      or(
        ilike(serviceOrders.code, pattern),
        ilike(serviceOrders.title, pattern),
        ilike(serviceOrders.description, pattern),
        ilike(serviceOrders.externalRef, pattern),
      )!,
    );
  }

  const where = and(...conditions);

  const [items, totalRows] = await Promise.all([
    dbOrTx(tx)
      .select()
      .from(serviceOrders)
      .where(where)
      .orderBy(desc(serviceOrders.createdAt)),
    dbOrTx(tx).select({ total: count() }).from(serviceOrders).where(where),
  ]);

  return {
    items,
    total: Number(totalRows[0]?.total ?? 0),
  };
}

export async function getServiceOrderById(
  id: string,
  tx?: DbTransaction,
): Promise<ServiceOrderRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const row = await dbOrTx(tx).query.serviceOrders.findFirst({
    where: and(
      eq(serviceOrders.id, id),
      eq(serviceOrders.companyId, ctx.companyId),
      isNull(serviceOrders.archivedAt),
    ),
  });

  if (row && ctx.role === "technician" && row.assignedTechnicianId !== ctx.userId) {
    throw new ForbiddenError();
  }

  return row;
}

export async function getServiceOrderByPublicToken(
  token: string,
  tx?: DbTransaction,
): Promise<ServiceOrderRecord | undefined> {
  if (!token || token.length < 16) return undefined;
  return dbOrTx(tx).query.serviceOrders.findFirst({
    where: and(eq(serviceOrders.publicToken, token), isNull(serviceOrders.archivedAt)),
  });
}

export async function findRecentCompletedOrderForRework(
  params: { companyId: string; clientId: string; primaryAssetUnitId?: string | null },
  tx?: DbTransaction,
): Promise<ServiceOrderRecord | undefined> {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const conditions = [
    eq(serviceOrders.companyId, params.companyId),
    eq(serviceOrders.clientId, params.clientId),
    gte(serviceOrders.completedAt, thirtyDaysAgo),
    isNull(serviceOrders.archivedAt),
  ];
  if (params.primaryAssetUnitId) {
    conditions.push(eq(serviceOrders.primaryAssetUnitId, params.primaryAssetUnitId));
  }

  return dbOrTx(tx).query.serviceOrders.findFirst({
    where: and(...conditions),
    orderBy: [desc(serviceOrders.completedAt)],
  });
}

export async function createServiceOrderRecord(
  input: {
    companyId: string;
    orderNumber: number;
    code: string;
    title: string;
    description: string | null;
    clientId: string;
    addressId: string | null;
    contractId: string | null;
    primaryAssetUnitId: string | null;
    typeId: string | null;
    assignedTechnicianId: string | null;
    status: ServiceOrderStatus;
    priority: ServiceOrderPriority;
    origin: "manual" | "recurring_contract" | "qr_portal" | "webhook";
    externalRef: string | null;
    slaResponseDueAt: Date | null;
    slaResolutionDueAt: Date | null;
    scheduledStartAt: Date | null;
    scheduledEndAt: Date | null;
    estimatedDurationMinutes: number;
    internalNotes: string | null;
    reworkOfServiceOrderId: string | null;
    createdByUserId: string | null;
  },
  tx: DbTransaction,
): Promise<ServiceOrderRecord> {
  const publicToken = crypto.randomBytes(24).toString("hex");

  const [created] = await tx
    .insert(serviceOrders)
    .values({
      ...input,
      publicToken,
    })
    .returning();

  return created!;
}

export async function updateServiceOrderRecord(
  id: string,
  companyId: string,
  patch: Partial<typeof serviceOrders.$inferInsert>,
  tx?: DbTransaction,
): Promise<ServiceOrderRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(serviceOrders)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(serviceOrders.id, id), eq(serviceOrders.companyId, companyId)))
    .returning();

  return updated;
}

export type ServiceOrderActorScope = {
  companyId: string;
  userId: string;
  role: CompanyRole | "super_admin";
};

export async function getServiceOrderForActorInternal(
  id: string,
  actor: ServiceOrderActorScope,
  tx?: DbTransaction,
): Promise<ServiceOrderRecord | undefined> {
  if (actor.role === "sales") return undefined;
  const row = await dbOrTx(tx).query.serviceOrders.findFirst({
    where: and(
      eq(serviceOrders.id, id),
      eq(serviceOrders.companyId, actor.companyId),
      isNull(serviceOrders.archivedAt),
    ),
  });

  if (!row) return undefined;
  if (actor.role === "technician" && row.assignedTechnicianId !== actor.userId) {
    return undefined;
  }
  return row;
}

export async function listServiceOrdersForMobileSyncInternal(
  actor: ServiceOrderActorScope,
  since?: Date | null,
  tx?: DbTransaction,
): Promise<ServiceOrderRecord[]> {
  if (actor.role === "sales") return [];
  const conditions = [
    eq(serviceOrders.companyId, actor.companyId),
    isNull(serviceOrders.archivedAt),
  ];

  if (actor.role === "technician") {
    conditions.push(eq(serviceOrders.assignedTechnicianId, actor.userId));
  }

  if (since && !Number.isNaN(since.getTime())) {
    conditions.push(gte(serviceOrders.updatedAt, since));
  }

  return dbOrTx(tx)
    .select()
    .from(serviceOrders)
    .where(and(...conditions))
    .orderBy(desc(serviceOrders.updatedAt))
    .limit(100);
}

export async function listServiceOrdersForAnalytics(
  since: Date,
  tx?: DbTransaction,
): Promise<ServiceOrderRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(serviceOrders)
    .where(
      and(
        eq(serviceOrders.companyId, ctx.companyId),
        gte(serviceOrders.createdAt, since),
        isNull(serviceOrders.archivedAt),
      ),
    )
    .orderBy(desc(serviceOrders.createdAt));
}

export async function listRecentPublicOrdersByAssetIdInternal(
  assetUnitId: string,
  companyId: string,
  limit = 5,
  tx?: DbTransaction,
) {
  return dbOrTx(tx)
    .select({
      id: serviceOrders.id,
      code: serviceOrders.code,
      title: serviceOrders.title,
      status: serviceOrders.status,
      customerSummary: serviceOrders.customerSummary,
      completedAt: serviceOrders.completedAt,
      createdAt: serviceOrders.createdAt,
    })
    .from(serviceOrders)
    .where(
      and(
        eq(serviceOrders.companyId, companyId),
        eq(serviceOrders.primaryAssetUnitId, assetUnitId),
        isNull(serviceOrders.archivedAt),
      ),
    )
    .orderBy(desc(serviceOrders.createdAt))
    .limit(limit);
}
