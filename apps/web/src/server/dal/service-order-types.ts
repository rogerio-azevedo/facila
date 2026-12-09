import "server-only";

import { and, asc, eq } from "drizzle-orm";

import type { ServiceOrderTypeInput } from "@/schemas/service-order-types";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { serviceOrderTypes } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceOrderTypeRecord = typeof serviceOrderTypes.$inferSelect;

export async function listServiceOrderTypes(
  tx?: DbTransaction,
): Promise<ServiceOrderTypeRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(serviceOrderTypes)
    .where(eq(serviceOrderTypes.companyId, ctx.companyId))
    .orderBy(asc(serviceOrderTypes.name));
}

export async function getServiceOrderTypeById(
  id: string,
  tx?: DbTransaction,
): Promise<ServiceOrderTypeRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.serviceOrderTypes.findFirst({
    where: and(
      eq(serviceOrderTypes.id, id),
      eq(serviceOrderTypes.companyId, ctx.companyId),
    ),
  });
}

export async function getServiceOrderTypeByIdInternal(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderTypeRecord | undefined> {
  return dbOrTx(tx).query.serviceOrderTypes.findFirst({
    where: and(
      eq(serviceOrderTypes.id, id),
      eq(serviceOrderTypes.companyId, companyId),
    ),
  });
}

export async function createServiceOrderType(
  input: ServiceOrderTypeInput,
  tx?: DbTransaction,
): Promise<ServiceOrderTypeRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(serviceOrderTypes)
    .values({
      companyId: ctx.companyId,
      name: input.name,
      color: input.color,
      category: input.category,
      defaultSlaResponseHours: input.defaultSlaResponseHours,
      defaultSlaResolutionHours: input.defaultSlaResolutionHours,
      defaultDurationMinutes: input.defaultDurationMinutes,
      defaultBillingMode: input.defaultBillingMode,
      requiresQuoteApproval: input.requiresQuoteApproval,
      defaultChecklistTemplateId: input.defaultChecklistTemplateId ?? null,
      segmentPack: input.segmentPack ?? null,
      active: input.active,
    })
    .returning();

  return created!;
}

export async function deleteServiceOrderType(
  id: string,
  tx?: DbTransaction,
): Promise<ServiceOrderTypeRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const [deleted] = await dbOrTx(tx)
    .delete(serviceOrderTypes)
    .where(
      and(eq(serviceOrderTypes.id, id), eq(serviceOrderTypes.companyId, ctx.companyId)),
    )
    .returning();

  return deleted;
}
