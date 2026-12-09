import "server-only";

import type {
  ServiceOrderBillingMode,
  ServiceOrderItemApprovalStatus,
} from "@facila/shared";
import { and, asc, eq } from "drizzle-orm";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { serviceOrderItems } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceOrderItemRecord = typeof serviceOrderItems.$inferSelect;

export async function listServiceOrderItems(
  serviceOrderId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderItemRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(serviceOrderItems)
    .where(
      and(
        eq(serviceOrderItems.companyId, companyId),
        eq(serviceOrderItems.serviceOrderId, serviceOrderId),
      ),
    )
    .orderBy(asc(serviceOrderItems.createdAt));
}

export async function listCompanyServiceOrderItemsByOrderIds(
  tx?: DbTransaction,
): Promise<ServiceOrderItemRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(serviceOrderItems)
    .where(eq(serviceOrderItems.companyId, ctx.companyId));
}

export async function createServiceOrderItemRecord(
  input: {
    companyId: string;
    serviceOrderId: string;
    itemKind: "product" | "service";
    productId: string | null;
    serviceCatalogId: string | null;
    assetUnitId: string | null;
    stockLocationId: string | null;
    description: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    discount: number;
    totalPrice: number;
    serialNumbers: string[];
    billingMode: ServiceOrderBillingMode;
    approvalStatus: ServiceOrderItemApprovalStatus;
  },
  tx?: DbTransaction,
): Promise<ServiceOrderItemRecord> {
  const [created] = await dbOrTx(tx)
    .insert(serviceOrderItems)
    .values({
      companyId: input.companyId,
      serviceOrderId: input.serviceOrderId,
      itemKind: input.itemKind,
      productId: input.productId,
      serviceCatalogId: input.serviceCatalogId,
      assetUnitId: input.assetUnitId,
      stockLocationId: input.stockLocationId,
      description: input.description,
      unit: input.unit,
      quantity: input.quantity.toFixed(4),
      unitPrice: input.unitPrice.toFixed(4),
      unitCost: input.unitCost.toFixed(4),
      discount: input.discount.toFixed(2),
      totalPrice: input.totalPrice.toFixed(2),
      serialNumbers: input.serialNumbers,
      billingMode: input.billingMode,
      approvalStatus: input.approvalStatus,
    })
    .returning();

  return created!;
}

export async function updateServiceOrderItemRecord(
  id: string,
  companyId: string,
  patch: Partial<typeof serviceOrderItems.$inferInsert>,
  tx?: DbTransaction,
): Promise<ServiceOrderItemRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(serviceOrderItems)
    .set(patch)
    .where(
      and(eq(serviceOrderItems.id, id), eq(serviceOrderItems.companyId, companyId)),
    )
    .returning();

  return updated;
}

export async function deleteServiceOrderItemRecord(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderItemRecord | undefined> {
  const [deleted] = await dbOrTx(tx)
    .delete(serviceOrderItems)
    .where(
      and(eq(serviceOrderItems.id, id), eq(serviceOrderItems.companyId, companyId)),
    )
    .returning();

  return deleted;
}
