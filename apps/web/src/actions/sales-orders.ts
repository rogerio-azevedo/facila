"use server";

import { and, asc, eq, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  addMonthsToYmd,
  computeSalesOrderTotals,
  splitInstallmentAmounts,
} from "@/lib/inventory-math";
import { salesOrderItemsArraySchema } from "@/schemas/sales-order-items";
import {
  salesOrderSchema,
  salesOrderUpdateSchema,
  type SalesOrderFormState,
} from "@/schemas/sales-orders";
import { createAccountReceivable } from "@/server/dal/accounts-receivable";
import { createAssetUnit } from "@/server/dal/asset-units";
import { getClientById } from "@/server/dal/clients";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getProductInvoiceByIdInternal } from "@/server/dal/product-invoices";
import { getProductById } from "@/server/dal/products";
import {
  createSalesOrderItemsBatch,
  listSalesOrderItems,
} from "@/server/dal/sales-order-items";
import {
  allocateNextSalesOrderNumber,
  createSalesOrderRecord,
  getSalesOrderById,
  updateSalesOrderDetails,
  updateSalesOrderStatus,
} from "@/server/dal/sales-orders";
import { applyBalanceDeltaAtomic } from "@/server/dal/stock-balances";
import { ensureDefaultStockLocationForCompany } from "@/server/dal/stock-locations";
import { recordStockMovement } from "@/server/dal/stock-movements";
import { db } from "@/server/db";
import { accountsReceivable } from "@/server/db/schema";
import { can } from "@/server/policies";

export async function createSalesOrderAction(input: {
  order: unknown;
  items: unknown;
  confirmImmediately?: boolean;
}): Promise<SalesOrderFormState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const orderParsed = salesOrderSchema.safeParse(input.order);
  const itemsParsed = salesOrderItemsArraySchema.safeParse(input.items);

  if (!orderParsed.success || !itemsParsed.success) {
    return {
      error:
        (!orderParsed.success && orderParsed.error.issues[0]?.message) ||
        (!itemsParsed.success && itemsParsed.error.issues[0]?.message) ||
        "Revise os dados do pedido e seus itens.",
      fieldErrors: {
        ...(orderParsed.success ? {} : orderParsed.error.flatten().fieldErrors),
      },
    };
  }

  const client = await getClientById(orderParsed.data.clientId);
  if (!client) {
    return { error: "Cliente não encontrado." };
  }

  const productList = await Promise.all(
    itemsParsed.data.map((item) => getProductById(item.productId)),
  );
  if (productList.some((p) => !p)) {
    return { error: "Um ou mais produtos selecionados não foram encontrados." };
  }

  const totals = computeSalesOrderTotals({
    items: itemsParsed.data,
    freightAmount: orderParsed.data.freightAmount,
    insuranceAmount: orderParsed.data.insuranceAmount,
    discountAmount: orderParsed.data.discountAmount,
    otherAmount: orderParsed.data.otherAmount,
  });

  try {
    const orderId = await db.transaction(async (tx) => {
      const orderNumber = await allocateNextSalesOrderNumber(ctx.companyId, tx);
      const defaultLocation = orderParsed.data.stockLocationId
        ? null
        : await ensureDefaultStockLocationForCompany(ctx.companyId, tx);

      const created = await createSalesOrderRecord(
        {
          ...orderParsed.data,
          stockLocationId: orderParsed.data.stockLocationId ?? defaultLocation?.id ?? null,
          orderNumber,
          totalProductsAmount: totals.totalProductsAmount,
          totalOrderAmount: totals.totalOrderAmount,
          status: "draft",
        },
        tx,
      );

      await createSalesOrderItemsBatch(
        itemsParsed.data.map((item, idx) => {
          const prod = productList[idx]!;
          return {
            companyId: ctx.companyId,
            salesOrderId: created.id,
            productId: prod.id,
            lineNumber: idx + 1,
            sku: prod.sku,
            description: prod.name,
            ncm: prod.ncm,
            cest: prod.cest,
            cfop: item.cfop ?? prod.cfopInternal,
            unit: prod.unit,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: Number(prod.costPrice),
            discount: item.discount,
            totalPrice: totals.itemTotals[idx]!,
            serialNumbers: item.serialNumbers,
            fiscalSnapshot: {
              origin: prod.origin,
              csosn: prod.csosn,
              icmsCst: prod.icmsCst,
              icmsRate: prod.icmsRate,
              pisCst: prod.pisCst,
              cofinsCst: prod.cofinsCst,
            },
          };
        }),
        tx,
      );

      return created.id;
    });

    if (input.confirmImmediately) {
      const confirmRes = await confirmSalesOrderAction(orderId);
      if (confirmRes.error) {
        revalidatePath("/sales");
        return {
          success: true,
          id: orderId,
          error: `Pedido salvo como rascunho, mas não pôde ser confirmado: ${confirmRes.error}`,
        };
      }
    }

    revalidatePath("/sales");
    revalidatePath("/inventory");
    revalidatePath("/assets");
    revalidatePath("/accounts-receivable");
    return { success: true, id: orderId };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Não foi possível criar o pedido.",
    };
  }
}

export async function confirmSalesOrderAction(
  salesOrderId: string,
): Promise<SalesOrderFormState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const order = await getSalesOrderById(salesOrderId);
  if (!order) {
    return { error: "Pedido não encontrado." };
  }
  if (order.status !== "draft") {
    return { error: "Apenas pedidos em rascunho podem ser confirmados." };
  }

  const items = await listSalesOrderItems(order.id);
  if (items.length === 0) {
    return { error: "Pedido sem itens não pode ser confirmado." };
  }

  try {
    await db.transaction(async (tx) => {
      const defaultLoc = await ensureDefaultStockLocationForCompany(ctx.companyId, tx);
      const dispatchLocationId = order.stockLocationId ?? defaultLoc.id;
      const isReturn = order.operationType === "return";
      const todayYmd = new Date().toISOString().slice(0, 10);

      for (const item of items) {
        const qty = Number(item.quantity);
        const delta = isReturn ? qty : -qty;
        const { balanceAfter } = await applyBalanceDeltaAtomic(
          {
            companyId: ctx.companyId,
            productId: item.productId,
            locationId: dispatchLocationId,
            delta,
            allowNegative: false,
          },
          tx,
        );

        await recordStockMovement(
          {
            companyId: ctx.companyId,
            productId: item.productId,
            locationId: dispatchLocationId,
            movementType: isReturn ? "in_return" : "out_sale",
            quantityDelta: delta,
            balanceAfter,
            unitCost: Number(item.unitCost),
            serialNumbers: item.serialNumbers,
            salesOrderId: order.id,
            notes: `Pedido #${order.orderNumber} (${order.operationType})`,
            createdByUserId: ctx.userId,
          },
          tx,
        );

        // Registra automaticamente ativos/seriais no parque do cliente para vendas/comodato
        if (
          !isReturn &&
          (order.operationType === "comodato" || order.operationType === "sale") &&
          item.serialNumbers.length > 0
        ) {
          const prod = await getProductById(item.productId, tx);
          const warrantyMonths = prod?.warrantyMonths ?? 0;
          const warrantyEndsYmd =
            warrantyMonths > 0
              ? addMonthsToYmd(todayYmd, warrantyMonths).toISOString().slice(0, 10)
              : null;

          for (const serial of item.serialNumbers) {
            await createAssetUnit(
              {
                productId: item.productId,
                name: item.description,
                brand: prod?.brand ?? null,
                modelName: prod?.modelName ?? null,
                serialNumber: serial,
                imeiOrMac: null,
                ownershipType:
                  order.operationType === "comodato" ? "comodato" : "sold_to_client",
                status: "installed",
                stockLocationId: null,
                clientId: order.clientId,
                addressId: null,
                contractId: null,
                installedAt: todayYmd,
                warrantyEndsAt: warrantyEndsYmd,
                notes: `Origem: Pedido #${order.orderNumber}`,
              },
              tx,
            );
          }
        }
      }

      // Gera parcelas em contas a receber para vendas com valor > 0
      const orderTotal = Number(order.totalOrderAmount);
      if (order.operationType === "sale" && orderTotal > 0) {
        const installmentValues = splitInstallmentAmounts(orderTotal, order.installmentsCount);
        const firstDueYmd = order.firstDueDate
          ? order.firstDueDate.toISOString().slice(0, 10)
          : todayYmd;
        const issueDate = new Date(Date.UTC(
          Number(todayYmd.slice(0, 4)),
          Number(todayYmd.slice(5, 7)) - 1,
          Number(todayYmd.slice(8, 10)),
        ));

        for (let idx = 0; idx < installmentValues.length; idx++) {
          const dueDate = addMonthsToYmd(firstDueYmd, idx);
          const competenceDate = new Date(
            Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), 1),
          );
          const suffix =
            installmentValues.length > 1
              ? ` (${idx + 1}/${installmentValues.length})`
              : "";

          await createAccountReceivable(
            {
              clientId: order.clientId,
              salesOrderId: order.id,
              origin: "sales_order",
              installmentNumber: idx + 1,
              installmentTotal: installmentValues.length,
              description: `Pedido #${order.orderNumber}${suffix}`,
              amount: installmentValues[idx]!,
              competenceDate,
              issueDate,
              dueDate,
              issuerId: order.issuerId,
              bankAccountId: order.bankAccountId,
              categoryId: order.categoryId,
              costCenterId: order.costCenterId,
              paymentMethod: order.paymentMethod as
                | "pix"
                | "boleto"
                | "transfer"
                | "cash"
                | "credit_card"
                | "debit_card"
                | "other",
              notes: order.notes ?? null,
            },
            tx,
          );
        }
      }

      await updateSalesOrderStatus(order.id, "confirmed", tx);
    });

    revalidatePath("/sales");
    revalidatePath(`/sales/${order.id}`);
    revalidatePath("/inventory");
    revalidatePath("/assets");
    revalidatePath("/accounts-receivable");
    revalidatePath(`/clients/${order.clientId}`);
    return { success: true, id: order.id };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Erro ao confirmar o pedido.",
    };
  }
}

export async function updateSalesOrderAction(
  salesOrderId: string,
  input: unknown,
): Promise<SalesOrderFormState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const parsed = salesOrderUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do pedido.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const order = await getSalesOrderById(salesOrderId);
  if (!order) {
    return { error: "Pedido não encontrado." };
  }
  if (order.status === "canceled") {
    return { error: "Pedidos cancelados não podem ser editados." };
  }
  if (order.status === "invoiced") {
    return { error: "Pedidos já faturados com NF-e autorizada não podem ser editados." };
  }

  if (order.activeProductInvoiceId) {
    const activeInvoice = await getProductInvoiceByIdInternal(
      order.activeProductInvoiceId,
      ctx.companyId,
    );
    if (
      activeInvoice &&
      ["authorized", "processing", "reconciliation_required", "retry_pending"].includes(
        activeInvoice.status,
      )
    ) {
      return {
        error: `Este pedido possui a NF-e nº ${activeInvoice.number} (${activeInvoice.status}) em andamento ou autorizada.`,
      };
    }
  }

  try {
    await db.transaction(async (tx) => {
      await updateSalesOrderDetails(order.id, parsed.data, tx);

      const orderTotal = Number(order.totalOrderAmount);
      if (order.status === "confirmed" && order.operationType === "sale" && orderTotal > 0) {
        const arRows = await tx
          .select()
          .from(accountsReceivable)
          .where(
            and(
              eq(accountsReceivable.companyId, ctx.companyId),
              eq(accountsReceivable.salesOrderId, order.id),
              isNull(accountsReceivable.archivedAt),
              ne(accountsReceivable.status, "canceled"),
            ),
          )
          .orderBy(asc(accountsReceivable.dueDate));

        const hasLockedReceivable = arRows.some(
          (row) =>
            row.status !== "pending" ||
            Boolean(row.boletoExternalId) ||
            Boolean(row.nossoNumero),
        );

        if (hasLockedReceivable) {
          if (parsed.data.installmentsCount !== order.installmentsCount) {
            throw new Error(
              "Não é possível alterar o número de parcelas pois já existe título pago ou boleto bancário emitido para este pedido.",
            );
          }
          return;
        }

        const todayYmd = new Date().toISOString().slice(0, 10);
        const firstDueYmd =
          parsed.data.firstDueDate ||
          order.firstDueDate?.toISOString().slice(0, 10) ||
          todayYmd;
        const now = new Date();

        if (arRows.length === parsed.data.installmentsCount && arRows.length > 0) {
          for (let idx = 0; idx < arRows.length; idx++) {
            const row = arRows[idx]!;
            const dueDate = addMonthsToYmd(firstDueYmd, idx);
            const competenceDate = new Date(
              Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), 1),
            );
            await tx
              .update(accountsReceivable)
              .set({
                dueDate,
                competenceDate,
                paymentMethod: parsed.data.paymentMethod,
                issuerId: parsed.data.issuerId ?? null,
                notes: parsed.data.notes ?? null,
                updatedAt: now,
              })
              .where(
                and(
                  eq(accountsReceivable.id, row.id),
                  eq(accountsReceivable.companyId, ctx.companyId),
                ),
              );
          }
        } else {
          if (arRows.length > 0) {
            await tx
              .update(accountsReceivable)
              .set({
                status: "canceled",
                archivedAt: now,
                updatedAt: now,
              })
              .where(
                and(
                  eq(accountsReceivable.companyId, ctx.companyId),
                  eq(accountsReceivable.salesOrderId, order.id),
                  isNull(accountsReceivable.archivedAt),
                  eq(accountsReceivable.status, "pending"),
                ),
              );
          }

          const installmentValues = splitInstallmentAmounts(
            orderTotal,
            parsed.data.installmentsCount,
          );
          const issueDate = new Date(
            Date.UTC(
              Number(todayYmd.slice(0, 4)),
              Number(todayYmd.slice(5, 7)) - 1,
              Number(todayYmd.slice(8, 10)),
            ),
          );

          for (let idx = 0; idx < installmentValues.length; idx++) {
            const dueDate = addMonthsToYmd(firstDueYmd, idx);
            const competenceDate = new Date(
              Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), 1),
            );
            const suffix =
              installmentValues.length > 1
                ? ` (${idx + 1}/${installmentValues.length})`
                : "";

            await createAccountReceivable(
              {
                clientId: order.clientId,
                salesOrderId: order.id,
                origin: "sales_order",
                installmentNumber: idx + 1,
                installmentTotal: installmentValues.length,
                description: `Pedido #${order.orderNumber}${suffix}`,
                amount: installmentValues[idx]!,
                competenceDate,
                issueDate,
                dueDate,
                issuerId: parsed.data.issuerId ?? null,
                bankAccountId: order.bankAccountId,
                categoryId: order.categoryId,
                costCenterId: order.costCenterId,
                paymentMethod: parsed.data.paymentMethod,
                notes: parsed.data.notes ?? null,
              },
              tx,
            );
          }
        }
      }
    });

    revalidatePath("/sales");
    revalidatePath(`/sales/${order.id}`);
    revalidatePath("/accounts-receivable");
    revalidatePath("/product-invoices");
    if (order.activeProductInvoiceId) {
      revalidatePath(`/product-invoices/${order.activeProductInvoiceId}`);
    }
    return { success: true, id: order.id };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Não foi possível atualizar o pedido.",
    };
  }
}

export async function cancelSalesOrderAction(
  salesOrderId: string,
): Promise<SalesOrderFormState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  const order = await getSalesOrderById(salesOrderId);
  if (!order) {
    return { error: "Pedido não encontrado." };
  }
  if (order.status !== "draft") {
    return {
      error: "Apenas pedidos em rascunho podem ser cancelados diretamente nesta etapa.",
    };
  }

  await db.transaction(async (tx) => {
    await updateSalesOrderStatus(order.id, "canceled", tx);
  });

  revalidatePath("/sales");
  revalidatePath(`/sales/${order.id}`);
  return { success: true, id: order.id };
}
