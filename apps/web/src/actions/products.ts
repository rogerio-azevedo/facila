"use server";

import { revalidatePath } from "next/cache";

import { productSchema, type ProductFormState } from "@/schemas/products";
import { requireCompanyContext } from "@/server/dal/context";
import { archiveProduct, createProduct, updateProduct } from "@/server/dal/products";
import { applyBalanceDeltaAtomic } from "@/server/dal/stock-balances";
import { ensureDefaultStockLocationForCompany } from "@/server/dal/stock-locations";
import { recordStockMovement } from "@/server/dal/stock-movements";
import { db } from "@/server/db";
import { isPgUniqueViolation } from "@/server/db/pg-errors";
import { can } from "@/server/policies";

function parseInitialStockQty(input: unknown): number {
  if (!input || typeof input !== "object" || !("initialStockQty" in input)) {
    return 0;
  }
  const raw = Number((input as { initialStockQty?: unknown }).initialStockQty ?? 0);
  if (!Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return Math.round(raw * 100) / 100;
}

export async function createProductAction(input: unknown): Promise<ProductFormState> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do produto.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const initialStockQty = parseInitialStockQty(input);

  try {
    const created = await db.transaction(async (tx) => {
      const product = await createProduct(parsed.data, tx);

      if (initialStockQty > 0) {
        const ctx = await requireCompanyContext();
        if (can(ctx, "stock-movements:manage")) {
          const defaultLocation = await ensureDefaultStockLocationForCompany(ctx.companyId, tx);
          const { balanceAfter } = await applyBalanceDeltaAtomic(
            {
              companyId: ctx.companyId,
              productId: product.id,
              locationId: defaultLocation.id,
              delta: initialStockQty,
              allowNegative: false,
            },
            tx,
          );
          await recordStockMovement(
            {
              companyId: ctx.companyId,
              productId: product.id,
              locationId: defaultLocation.id,
              movementType: "in_purchase",
              quantityDelta: initialStockQty,
              balanceAfter,
              unitCost: Number(product.costPrice ?? 0),
              notes: "Estoque inicial no cadastro do produto",
              createdByUserId: ctx.userId,
            },
            tx,
          );
        }
      }

      return product;
    });

    revalidatePath("/products");
    revalidatePath("/inventory");
    return { success: true, id: created.id };
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      return { error: "Já existe um produto cadastrado com este SKU." };
    }
    return { error: "Não foi possível cadastrar o produto." };
  }
}

export async function updateProductAction(
  id: string,
  input: unknown,
): Promise<ProductFormState> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do produto.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const updated = await updateProduct(id, parsed.data);
    if (!updated) {
      return { error: "Produto não encontrado." };
    }
    revalidatePath("/products");
    revalidatePath("/inventory");
    return { success: true, id: updated.id };
  } catch (error) {
    if (isPgUniqueViolation(error)) {
      return { error: "Já existe outro produto cadastrado com este SKU." };
    }
    return { error: "Não foi possível atualizar o produto." };
  }
}

export async function archiveProductAction(id: string): Promise<ProductFormState> {
  try {
    const archived = await archiveProduct(id);
    if (!archived) {
      return { error: "Produto não encontrado." };
    }
    revalidatePath("/products");
    revalidatePath("/inventory");
    return { success: true, id: archived.id };
  } catch {
    return { error: "Não foi possível arquivar o produto." };
  }
}
