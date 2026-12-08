"use server";

import { revalidatePath } from "next/cache";

import { computeMovementDelta } from "@/lib/inventory-math";
import {
  stockMovementCreateSchema,
  stockTransferSchema,
  type StockMovementFormState,
} from "@/schemas/stock-movements";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getProductById } from "@/server/dal/products";
import { applyBalanceDeltaAtomic } from "@/server/dal/stock-balances";
import { getStockLocationById } from "@/server/dal/stock-locations";
import { recordStockMovement } from "@/server/dal/stock-movements";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function createStockMovementAction(
  input: unknown,
): Promise<StockMovementFormState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-movements:manage")) {
    throw new ForbiddenError();
  }

  const parsed = stockMovementCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados da movimentação.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const [product, location] = await Promise.all([
    getProductById(parsed.data.productId),
    getStockLocationById(parsed.data.locationId),
  ]);

  if (!product) {
    return { error: "Produto não encontrado." };
  }
  if (!location) {
    return { error: "Local de estoque não encontrado." };
  }

  const delta = computeMovementDelta(
    parsed.data.movementType,
    parsed.data.quantity,
    parsed.data.adjustmentDirection,
  );

  try {
    await db.transaction(async (tx) => {
      const { balanceAfter } = await applyBalanceDeltaAtomic(
        {
          companyId: ctx.companyId,
          productId: product.id,
          locationId: location.id,
          delta,
          allowNegative: false,
        },
        tx,
      );

      await recordStockMovement(
        {
          companyId: ctx.companyId,
          productId: product.id,
          locationId: location.id,
          movementType: parsed.data.movementType,
          quantityDelta: delta,
          balanceAfter,
          unitCost: parsed.data.unitCost ?? Number(product.costPrice),
          serialNumbers: parsed.data.serialNumbers,
          notes: parsed.data.notes ?? null,
          createdByUserId: ctx.userId,
        },
        tx,
      );
    });

    revalidatePath("/inventory");
    revalidatePath("/products");
    revalidatePath("/field");
    return { success: true };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Erro ao registrar movimentação.",
    };
  }
}

export async function transferStockAction(
  input: unknown,
): Promise<StockMovementFormState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-movements:manage")) {
    throw new ForbiddenError();
  }

  const parsed = stockTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados da transferência.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const [product, fromLocation, toLocation] = await Promise.all([
    getProductById(parsed.data.productId),
    getStockLocationById(parsed.data.fromLocationId),
    getStockLocationById(parsed.data.toLocationId),
  ]);

  if (!product || !fromLocation || !toLocation) {
    return { error: "Produto ou locais de estoque não encontrados." };
  }

  try {
    await db.transaction(async (tx) => {
      const outRes = await applyBalanceDeltaAtomic(
        {
          companyId: ctx.companyId,
          productId: product.id,
          locationId: fromLocation.id,
          delta: -parsed.data.quantity,
          allowNegative: false,
        },
        tx,
      );

      await recordStockMovement(
        {
          companyId: ctx.companyId,
          productId: product.id,
          locationId: fromLocation.id,
          counterpartyLocationId: toLocation.id,
          movementType: "transfer_out",
          quantityDelta: -parsed.data.quantity,
          balanceAfter: outRes.balanceAfter,
          unitCost: Number(product.costPrice),
          serialNumbers: parsed.data.serialNumbers,
          notes: parsed.data.notes ?? `Transferência para ${toLocation.name}`,
          createdByUserId: ctx.userId,
        },
        tx,
      );

      const inRes = await applyBalanceDeltaAtomic(
        {
          companyId: ctx.companyId,
          productId: product.id,
          locationId: toLocation.id,
          delta: parsed.data.quantity,
          allowNegative: false,
        },
        tx,
      );

      await recordStockMovement(
        {
          companyId: ctx.companyId,
          productId: product.id,
          locationId: toLocation.id,
          counterpartyLocationId: fromLocation.id,
          movementType: "transfer_in",
          quantityDelta: parsed.data.quantity,
          balanceAfter: inRes.balanceAfter,
          unitCost: Number(product.costPrice),
          serialNumbers: parsed.data.serialNumbers,
          notes: parsed.data.notes ?? `Recebido de ${fromLocation.name}`,
          createdByUserId: ctx.userId,
        },
        tx,
      );
    });

    revalidatePath("/inventory");
    revalidatePath("/field");
    return { success: true };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Erro ao transferir estoque.",
    };
  }
}
