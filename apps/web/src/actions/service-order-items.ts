"use server";

import { revalidatePath } from "next/cache";

import { serviceOrderItemCreateSchema } from "@/schemas/service-order-items";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getProductById } from "@/server/dal/products";
import { createServiceOrderEventRecord } from "@/server/dal/service-order-events";
import {
  createServiceOrderItemRecord,
  deleteServiceOrderItemRecord,
} from "@/server/dal/service-order-items";
import { getServiceOrderById, updateServiceOrderRecord } from "@/server/dal/service-orders";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function addServiceOrderItemAction(input: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderItemCreateSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Revise os dados do item." };
  }

  const order = await getServiceOrderById(parsed.data.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  let unitCost = parsed.data.unitCost;
  if (parsed.data.itemKind === "product" && parsed.data.productId) {
    const prod = await getProductById(parsed.data.productId);
    if (prod) {
      unitCost = Number(prod.costPrice);
    }
  }

  const totalPrice = Math.max(
    0,
    Number((parsed.data.quantity * parsed.data.unitPrice - parsed.data.discount).toFixed(2)),
  );

  await db.transaction(async (tx) => {
    await createServiceOrderItemRecord(
      {
        companyId: ctx.companyId,
        serviceOrderId: order.id,
        itemKind: parsed.data.itemKind,
        productId: parsed.data.productId ?? null,
        serviceCatalogId: parsed.data.serviceCatalogId ?? null,
        assetUnitId: parsed.data.assetUnitId ?? null,
        stockLocationId: parsed.data.stockLocationId ?? null,
        description: parsed.data.description,
        unit: parsed.data.unit,
        quantity: parsed.data.quantity,
        unitPrice: parsed.data.unitPrice,
        unitCost,
        discount: parsed.data.discount,
        totalPrice,
        serialNumbers: parsed.data.serialNumbers,
        billingMode: parsed.data.billingMode,
        approvalStatus: parsed.data.approvalStatus,
      },
      tx,
    );

    if (
      parsed.data.approvalStatus === "pending_customer" &&
      order.status === "in_progress"
    ) {
      await updateServiceOrderRecord(
        order.id,
        ctx.companyId,
        { status: "awaiting_approval" },
        tx,
      );
    }

    await createServiceOrderEventRecord(
      {
        companyId: ctx.companyId,
        serviceOrderId: order.id,
        eventType: "item_added",
        visibility: parsed.data.approvalStatus === "pending_customer" ? "public" : "internal",
        actorUserId: ctx.userId,
        message: `Item adicionado: ${parsed.data.quantity} ${parsed.data.unit} × ${parsed.data.description}.`,
      },
      tx,
    );
  });

  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath(`/os/${order.publicToken}`);
  revalidatePath("/service-orders");
  return { success: true };
}

export async function removeServiceOrderItemAction(serviceOrderId: string, itemId: string) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const order = await getServiceOrderById(serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  await deleteServiceOrderItemRecord(itemId, ctx.companyId);
  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath(`/os/${order.publicToken}`);
  return { success: true };
}
