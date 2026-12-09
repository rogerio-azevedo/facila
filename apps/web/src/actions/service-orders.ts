"use server";

import { canTransitionServiceOrder, type ServiceOrderStatus } from "@facila/shared";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { addMonthsToYmd } from "@/lib/inventory-math";
import {
  formatServiceOrderCode,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";
import {
  publicQrAssetTicketSchema,
  publicQuoteDecisionSchema,
  publicServiceOrderRatingSchema,
  serviceOrderCreateSchema,
  serviceOrderReportSchema,
  serviceOrderTransitionSchema,
  serviceOrderUpdateScheduleSchema,
} from "@/schemas/service-orders";
import { createAccountReceivable } from "@/server/dal/accounts-receivable";
import {
  getPrimaryAddressForClient,
  getPrimaryAddressForClientInternal,
} from "@/server/dal/addresses";
import {
  createAssetUnit,
  getAssetUnitByQrTokenInternal,
  listAssetUnitsByContractId,
} from "@/server/dal/asset-units";
import { getChecklistTemplateById } from "@/server/dal/checklist-templates";
import { getClientById, getClientContactInfoInternal } from "@/server/dal/clients";
import { getCompanyById } from "@/server/dal/companies";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getProductById } from "@/server/dal/products";
import { createSalesOrderItemsBatch } from "@/server/dal/sales-order-items";
import {
  allocateNextSalesOrderNumber,
  createSalesOrderRecord,
} from "@/server/dal/sales-orders";
import { createServiceOrderChecklistRecord } from "@/server/dal/service-order-checklists";
import { createServiceOrderEventRecord } from "@/server/dal/service-order-events";
import {
  listServiceOrderItems,
  updateServiceOrderItemRecord,
} from "@/server/dal/service-order-items";
import { allocateNextServiceOrderNumber } from "@/server/dal/service-order-sequences";
import { getServiceOrderTypeById } from "@/server/dal/service-order-types";
import {
  createServiceOrderRecord,
  findRecentCompletedOrderForRework,
  getServiceOrderById,
  getServiceOrderByPublicToken,
  updateServiceOrderRecord,
} from "@/server/dal/service-orders";
import { applyBalanceDeltaAtomic } from "@/server/dal/stock-balances";
import {
  ensureDefaultStockLocationForCompany,
  listStockLocations,
} from "@/server/dal/stock-locations";
import { recordStockMovement } from "@/server/dal/stock-movements";
import { db } from "@/server/db";
import { sendTransactionalEmail } from "@/server/email/smtp-sender";
import { can } from "@/server/policies";

export type ServiceOrderActionState = {
  success?: boolean;
  error?: string;
  id?: string;
  code?: string;
  publicToken?: string;
};

export async function createServiceOrderAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados da Ordem de Serviço.",
    };
  }

  const data = parsed.data;
  const [client, osType, primaryAddress, reworkCandidate] = await Promise.all([
    getClientById(data.clientId),
    data.typeId ? getServiceOrderTypeById(data.typeId) : Promise.resolve(undefined),
    data.addressId ? Promise.resolve(undefined) : getPrimaryAddressForClient(data.clientId),
    findRecentCompletedOrderForRework({
      companyId: ctx.companyId,
      clientId: data.clientId,
      primaryAssetUnitId: data.primaryAssetUnitId,
    }),
  ]);

  if (!client) {
    return { error: "Cliente não encontrado." };
  }

  const now = new Date();
  const slaResponseHours = osType?.defaultSlaResponseHours ?? 4;
  const slaResolutionHours = osType?.defaultSlaResolutionHours ?? 24;
  const durationMinutes = data.estimatedDurationMinutes || osType?.defaultDurationMinutes || 60;

  const scheduledStartAt = data.scheduledStartAt ? new Date(data.scheduledStartAt) : null;
  const scheduledEndAt =
    scheduledStartAt && !Number.isNaN(scheduledStartAt.getTime())
      ? new Date(scheduledStartAt.getTime() + durationMinutes * 60_000)
      : null;

  let initialStatus: ServiceOrderStatus = data.status ?? "open";
  if (!data.status) {
    if (osType?.requiresQuoteApproval && !data.contractId) {
      initialStatus = "quote_pending";
    } else if (scheduledStartAt && data.assignedTechnicianId) {
      initialStatus = "scheduled";
    }
  }

  const defaultChecklist = osType?.defaultChecklistTemplateId
    ? await getChecklistTemplateById(osType.defaultChecklistTemplateId)
    : undefined;

  const removalComodatoAssets =
    osType?.category === "removal" && data.contractId
      ? (await listAssetUnitsByContractId(data.contractId)).filter(
          (a) => a.ownershipType === "comodato" && a.status === "installed",
        )
      : [];

  try {
    const created = await db.transaction(async (tx) => {
      const orderNumber = await allocateNextServiceOrderNumber(ctx.companyId, tx);
      const code = formatServiceOrderCode(orderNumber);

      const order = await createServiceOrderRecord(
        {
          companyId: ctx.companyId,
          orderNumber,
          code,
          title: data.title,
          description: data.description ?? null,
          clientId: data.clientId,
          addressId: data.addressId ?? primaryAddress?.id ?? null,
          contractId: data.contractId ?? null,
          primaryAssetUnitId: data.primaryAssetUnitId ?? null,
          typeId: data.typeId ?? null,
          assignedTechnicianId: data.assignedTechnicianId ?? null,
          status: initialStatus,
          priority: data.priority,
          origin: data.origin,
          externalRef: data.externalRef ?? null,
          slaResponseDueAt: new Date(now.getTime() + slaResponseHours * 3600_000),
          slaResolutionDueAt: new Date(now.getTime() + slaResolutionHours * 3600_000),
          scheduledStartAt:
            scheduledStartAt && !Number.isNaN(scheduledStartAt.getTime())
              ? scheduledStartAt
              : null,
          scheduledEndAt,
          estimatedDurationMinutes: durationMinutes,
          internalNotes: data.internalNotes ?? null,
          reworkOfServiceOrderId:
            osType?.category === "corrective" && reworkCandidate
              ? reworkCandidate.id
              : null,
          createdByUserId: ctx.userId,
        },
        tx,
      );

      if (defaultChecklist) {
        await createServiceOrderChecklistRecord(
          {
            companyId: ctx.companyId,
            serviceOrderId: order.id,
            templateId: defaultChecklist.id,
            title: defaultChecklist.name,
            items: defaultChecklist.itemsSchema.map((item) => ({
              ...item,
              status: "pending",
              value: null,
              note: null,
              answeredAt: null,
            })),
          },
          tx,
        );
      }

      if (removalComodatoAssets.length > 0) {
        await createServiceOrderChecklistRecord(
          {
            companyId: ctx.companyId,
            serviceOrderId: order.id,
            templateId: null,
            title: `Recolhimento de Comodato (${removalComodatoAssets.length} equipamentos)`,
            items: removalComodatoAssets.map((asset) => ({
              id: `comodato-${asset.id}`,
              label: `Recolher ${asset.name}${asset.serialNumber ? ` (S/N: ${asset.serialNumber})` : ""}`,
              type: "ok_fail",
              required: true,
              onFail: { requirePhoto: true, requireNote: true },
              status: "pending",
              value: null,
              note: null,
              answeredAt: null,
            })),
          },
          tx,
        );
      }

      await createServiceOrderEventRecord(
        {
          companyId: ctx.companyId,
          serviceOrderId: order.id,
          eventType: "status_change",
          visibility: "public",
          actorUserId: ctx.userId,
          message: `Ordem de serviço ${code} aberta (${serviceOrderStatusLabels[initialStatus]}).`,
          payload: { to: initialStatus },
        },
        tx,
      );

      return order;
    });

    revalidatePath("/service-orders");
    revalidatePath("/field");
    return { success: true, id: created.id, code: created.code };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Não foi possível criar a OS.",
    };
  }
}

export async function transitionServiceOrderAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderTransitionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Transição de status inválida." };
  }

  const order = await getServiceOrderById(parsed.data.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  if (parsed.data.nextStatus === "invoiced" && !can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  if (!canTransitionServiceOrder(order.status, parsed.data.nextStatus)) {
    return {
      error: `Não é permitido mover de "${serviceOrderStatusLabels[order.status]}" para "${serviceOrderStatusLabels[parsed.data.nextStatus]}".`,
    };
  }

  const now = new Date();
  const patch: Record<string, unknown> = {
    status: parsed.data.nextStatus,
  };

  if (parsed.data.nextStatus === "en_route" && !order.enRouteAt) {
    patch.enRouteAt = now;
  }
  if (parsed.data.nextStatus === "in_progress") {
    if (!order.checkedInAt) patch.checkedInAt = now;
    if (parsed.data.latitude != null) patch.checkedInLat = parsed.data.latitude;
    if (parsed.data.longitude != null) patch.checkedInLng = parsed.data.longitude;
  }
  if (parsed.data.nextStatus === "completed") {
    patch.completedAt = now;
    if (order.checkedInAt && !order.laborMinutes) {
      patch.laborMinutes = Math.max(
        1,
        Math.round((now.getTime() - new Date(order.checkedInAt).getTime()) / 60_000),
      );
    }
  }

  await db.transaction(async (tx) => {
    await updateServiceOrderRecord(order.id, ctx.companyId, patch, tx);
    await createServiceOrderEventRecord(
      {
        companyId: ctx.companyId,
        serviceOrderId: order.id,
        eventType:
          parsed.data.nextStatus === "in_progress" && !order.checkedInAt
            ? "checkin"
            : parsed.data.nextStatus === "completed"
              ? "checkout"
              : "status_change",
        visibility: "public",
        actorUserId: ctx.userId,
        message:
          parsed.data.note?.trim() ||
          `Status alterado: ${serviceOrderStatusLabels[order.status]} → ${serviceOrderStatusLabels[parsed.data.nextStatus]}.`,
        payload: {
          from: order.status,
          to: parsed.data.nextStatus,
          lat: parsed.data.latitude ?? undefined,
          lng: parsed.data.longitude ?? undefined,
        },
      },
      tx,
    );
  });

  revalidatePath("/service-orders");
  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath("/field");
  revalidatePath(`/os/${order.publicToken}`);
  return { success: true, id: order.id };
}

export async function updateServiceOrderScheduleAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderUpdateScheduleSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Dados de agendamento inválidos." };
  }

  const order = await getServiceOrderById(parsed.data.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  const duration = parsed.data.estimatedDurationMinutes ?? order.estimatedDurationMinutes;
  const start = parsed.data.scheduledStartAt
    ? new Date(parsed.data.scheduledStartAt)
    : null;
  const end =
    start && !Number.isNaN(start.getTime())
      ? new Date(start.getTime() + duration * 60_000)
      : null;

  const shouldPromoteToScheduled =
    order.status === "open" && Boolean(start) && Boolean(parsed.data.assignedTechnicianId);

  await db.transaction(async (tx) => {
    await updateServiceOrderRecord(
      order.id,
      ctx.companyId,
      {
        assignedTechnicianId: parsed.data.assignedTechnicianId ?? null,
        scheduledStartAt: start && !Number.isNaN(start.getTime()) ? start : null,
        scheduledEndAt: end,
        estimatedDurationMinutes: duration,
        ...(shouldPromoteToScheduled ? { status: "scheduled" } : {}),
      },
      tx,
    );

    await createServiceOrderEventRecord(
      {
        companyId: ctx.companyId,
        serviceOrderId: order.id,
        eventType: "status_change",
        visibility: "internal",
        actorUserId: ctx.userId,
        message: start
          ? `Agendamento atualizado para ${new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            }).format(start)}.`
          : "Responsável da OS atualizado.",
      },
      tx,
    );
  });

  revalidatePath("/service-orders");
  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath("/field");
  return { success: true, id: order.id };
}

export async function saveServiceOrderReportAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderReportSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Dados do laudo inválidos." };
  }

  const order = await getServiceOrderById(parsed.data.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  const now = new Date();
  const hasNewSignature =
    Boolean(parsed.data.customerSignatureDataUrl) && !order.customerSignedAt;

  await db.transaction(async (tx) => {
    await updateServiceOrderRecord(
      order.id,
      ctx.companyId,
      {
        technicalReport: parsed.data.technicalReport ?? order.technicalReport,
        customerSummary: parsed.data.customerSummary ?? order.customerSummary,
        internalNotes: parsed.data.internalNotes ?? order.internalNotes,
        laborMinutes: parsed.data.laborMinutes ?? order.laborMinutes,
        ...(parsed.data.customerSignatureDataUrl
          ? {
              customerSignatureDataUrl: parsed.data.customerSignatureDataUrl,
              customerSignedByName: parsed.data.customerSignedByName || "Responsável no local",
              customerSignedAt: order.customerSignedAt ?? now,
            }
          : {}),
      },
      tx,
    );

    if (hasNewSignature) {
      await createServiceOrderEventRecord(
        {
          companyId: ctx.companyId,
          serviceOrderId: order.id,
          eventType: "signed",
          visibility: "public",
          actorUserId: ctx.userId,
          message: `Assinatura digital coletada de ${parsed.data.customerSignedByName || "Responsável no local"}.`,
        },
        tx,
      );
    }
  });

  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath(`/os/${order.publicToken}`);
  return { success: true, id: order.id };
}

export async function invoiceAndCloseServiceOrderAction(
  serviceOrderId: string,
): Promise<ServiceOrderActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const order = await getServiceOrderById(serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }
  if (order.status !== "completed") {
    return { error: "Conclua a OS antes de faturar e encerrar." };
  }

  const items = await listServiceOrderItems(order.id, ctx.companyId);
  const activeItems = items.filter((item) => item.approvalStatus !== "rejected");
  const allLocations = await listStockLocations();
  const techVan = order.assignedTechnicianId
    ? allLocations.find(
        (l) => l.type === "technician_van" && l.technicianUserId === order.assignedTechnicianId,
      )
    : undefined;

  try {
    await db.transaction(async (tx) => {
      const defaultLoc = await ensureDefaultStockLocationForCompany(ctx.companyId, tx);
      const todayYmd = new Date().toISOString().slice(0, 10);
      const todayDate = new Date(
        Date.UTC(
          Number(todayYmd.slice(0, 4)),
          Number(todayYmd.slice(5, 7)) - 1,
          Number(todayYmd.slice(8, 10)),
        ),
      );
      const competenceDate = new Date(
        Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), 1),
      );

      // 1. Baixar estoque e registrar ativos/comodato para itens de produto ainda não baixados
      const productItems = activeItems.filter((i) => i.itemKind === "product" && i.productId);
      for (const item of productItems) {
        if (!item.stockDeductedAt) {
          const locationId = item.stockLocationId ?? techVan?.id ?? defaultLoc.id;
          const qty = Number(item.quantity);
          const { balanceAfter } = await applyBalanceDeltaAtomic(
            {
              companyId: ctx.companyId,
              productId: item.productId!,
              locationId,
              delta: -qty,
              allowNegative: false,
            },
            tx,
          );

          await recordStockMovement(
            {
              companyId: ctx.companyId,
              productId: item.productId!,
              locationId,
              movementType: "out_service_order",
              quantityDelta: -qty,
              balanceAfter,
              unitCost: Number(item.unitCost),
              serialNumbers: item.serialNumbers,
              serviceOrderId: order.id,
              notes: `Consumo na ${order.code} (${item.billingMode})`,
              createdByUserId: ctx.userId,
            },
            tx,
          );

          await updateServiceOrderItemRecord(
            item.id,
            ctx.companyId,
            { stockDeductedAt: new Date() },
            tx,
          );
        }

        // Registrar seriais instalados em comodato ou venda
        if (
          (item.billingMode === "comodato" || item.billingMode === "billable_now") &&
          item.serialNumbers.length > 0
        ) {
          const prod = await getProductById(item.productId!, tx);
          const warrantyMonths = prod?.warrantyMonths ?? 0;
          const warrantyEndsYmd =
            warrantyMonths > 0
              ? addMonthsToYmd(todayYmd, warrantyMonths).toISOString().slice(0, 10)
              : null;

          for (const serial of item.serialNumbers) {
            await createAssetUnit(
              {
                productId: item.productId!,
                name: item.description,
                brand: prod?.brand ?? null,
                modelName: prod?.modelName ?? null,
                serialNumber: serial,
                imeiOrMac: null,
                ownershipType:
                  item.billingMode === "comodato" ? "comodato" : "sold_to_client",
                status: "installed",
                stockLocationId: null,
                clientId: order.clientId,
                addressId: order.addressId,
                contractId: order.contractId,
                installedAt: todayYmd,
                warrantyEndsAt: warrantyEndsYmd,
                notes: `Instalado via ${order.code}`,
              },
              tx,
            );
          }
        }
      }

      // 2. Separar e gerar Pedidos de Venda / Remessa Comodato (prontos para NF-e Modelo 55)
      const soldProducts = productItems.filter(
        (i) => i.billingMode === "billable_now" && !i.salesOrderId,
      );
      const comodatoProducts = productItems.filter(
        (i) => i.billingMode === "comodato" && !i.salesOrderId,
      );

      let saleSalesOrderId: string | null = null;

      const createOrderFromOsItems = async (
        subset: typeof productItems,
        operationType: "sale" | "comodato",
      ) => {
        const orderNumber = await allocateNextSalesOrderNumber(ctx.companyId, tx);
        const totalProd = Number(
          subset.reduce((acc, i) => acc + Number(i.totalPrice), 0).toFixed(2),
        );
        const isSale = operationType === "sale";
        const salesOrder = await createSalesOrderRecord(
          {
            clientId: order.clientId,
            issuerId: null,
            stockLocationId: techVan?.id ?? defaultLoc.id,
            serviceOrderId: order.id,
            operationType,
            natOp: isSale
              ? "Venda de mercadoria"
              : "Remessa de bem por conta de contrato de comodato",
            freightMode: "9",
            volumesCount: null,
            freightAmount: 0,
            insuranceAmount: 0,
            discountAmount: 0,
            otherAmount: 0,
            paymentMethod: "boleto",
            installmentsCount: 1,
            firstDueDate: todayYmd,
            bankAccountId: null,
            categoryId: null,
            costCenterId: null,
            notes: isSale
              ? `Venda de peças gerada pela ${order.code}`
              : `Remessa em comodato gerada pela ${order.code}`,
            additionalInfo: `Ref. Ordem de Serviço ${order.code}`,
            orderNumber,
            totalProductsAmount: totalProd,
            totalOrderAmount: isSale ? totalProd : 0,
            status: "confirmed",
          },
          tx,
        );

        const itemRows = [];
        for (let idx = 0; idx < subset.length; idx++) {
          const item = subset[idx]!;
          const prod = await getProductById(item.productId!, tx);
          itemRows.push({
            companyId: ctx.companyId,
            salesOrderId: salesOrder.id,
            productId: item.productId!,
            lineNumber: idx + 1,
            sku: prod?.sku ?? "ITEM",
            description: item.description,
            ncm: prod?.ncm ?? null,
            cest: prod?.cest ?? null,
            cfop: isSale ? (prod?.cfopInternal ?? null) : "5908",
            unit: item.unit,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
            unitCost: Number(item.unitCost),
            discount: Number(item.discount),
            totalPrice: Number(item.totalPrice),
            serialNumbers: item.serialNumbers,
            fiscalSnapshot: null,
          });
        }
        await createSalesOrderItemsBatch(itemRows, tx);

        for (const item of subset) {
          await updateServiceOrderItemRecord(
            item.id,
            ctx.companyId,
            { salesOrderId: salesOrder.id },
            tx,
          );
        }

        return salesOrder;
      };

      if (soldProducts.length > 0) {
        const saleOrder = await createOrderFromOsItems(soldProducts, "sale");
        saleSalesOrderId = saleOrder.id;
      }
      if (comodatoProducts.length > 0) {
        await createOrderFromOsItems(comodatoProducts, "comodato");
      }

      // 3. Gerar Contas a Receber separadas: Peças Vendidas (vínculo NF-e) vs Serviços (pronto NFS-e)
      const billableProductItems = activeItems.filter(
        (i) => i.itemKind === "product" && i.billingMode === "billable_now" && !i.receivableId,
      );
      const billableServiceItems = activeItems.filter(
        (i) => i.itemKind === "service" && i.billingMode === "billable_now" && !i.receivableId,
      );
      const billableProductsTotal = Number(
        billableProductItems.reduce((acc, i) => acc + Number(i.totalPrice), 0).toFixed(2),
      );
      const billableServicesTotal = Number(
        billableServiceItems.reduce((acc, i) => acc + Number(i.totalPrice), 0).toFixed(2),
      );
      const billableTotal = Number((billableProductsTotal + billableServicesTotal).toFixed(2));
      const dueDate = new Date(todayDate.getTime() + 7 * 24 * 60 * 60 * 1000);

      let receivableId: string | null = null;
      const generatedReceivableIds: string[] = [];

      if (billableProductsTotal > 0) {
        const linkedSalesOrderId =
          saleSalesOrderId ?? billableProductItems.find((i) => i.salesOrderId)?.salesOrderId ?? null;
        const arProd = await createAccountReceivable(
          {
            clientId: order.clientId,
            contractId: order.contractId,
            salesOrderId: linkedSalesOrderId,
            serviceOrderId: order.id,
            origin: "service_order",
            description:
              billableServicesTotal > 0
                ? `${order.code} (Peças/Equipamentos) — ${order.title}`
                : `${order.code} — ${order.title}`,
            amount: billableProductsTotal,
            competenceDate,
            issueDate: todayDate,
            dueDate,
            notes: `Faturamento de mercadorias gerado ao encerrar ${order.code}.`,
          },
          tx,
        );
        receivableId = arProd.id;
        generatedReceivableIds.push(arProd.id);

        for (const item of billableProductItems) {
          await updateServiceOrderItemRecord(
            item.id,
            ctx.companyId,
            { receivableId: arProd.id },
            tx,
          );
        }
      }

      if (billableServicesTotal > 0) {
        const arServ = await createAccountReceivable(
          {
            clientId: order.clientId,
            contractId: order.contractId,
            serviceOrderId: order.id,
            origin: "service_order",
            description:
              billableProductsTotal > 0
                ? `${order.code} (Serviços) — ${order.title}`
                : `${order.code} — ${order.title}`,
            amount: billableServicesTotal,
            competenceDate,
            issueDate: todayDate,
            dueDate,
            notes: `Faturamento de serviços gerado ao encerrar ${order.code}.`,
          },
          tx,
        );
        receivableId = receivableId ?? arServ.id;
        generatedReceivableIds.push(arServ.id);

        for (const item of billableServiceItems) {
          await updateServiceOrderItemRecord(
            item.id,
            ctx.companyId,
            { receivableId: arServ.id },
            tx,
          );
        }
      }

      await updateServiceOrderRecord(order.id, ctx.companyId, { status: "invoiced" }, tx);
      await createServiceOrderEventRecord(
        {
          companyId: ctx.companyId,
          serviceOrderId: order.id,
          eventType: "invoiced",
          visibility: "public",
          actorUserId: ctx.userId,
          message:
            billableTotal > 0
              ? `OS encerrada e faturada (${generatedReceivableIds.length} título(s), total R$ ${billableTotal.toFixed(2)}${comodatoProducts.length > 0 ? " + remessa em comodato pronta para NF-e" : ""}).`
              : comodatoProducts.length > 0
                ? "OS encerrada com remessa em comodato pronta para emissão de NF-e (CFOP 5908)."
                : "OS encerrada e conferida (coberta por contrato/garantia/comodato, sem cobrança avulsa).",
          payload: { billableTotal, receivableId, generatedReceivableIds },
        },
        tx,
      );
    });

    revalidatePath("/service-orders");
    revalidatePath(`/service-orders/${order.id}`);
    revalidatePath("/inventory");
    revalidatePath("/assets");
    revalidatePath("/sales");
    revalidatePath("/accounts-receivable");
    revalidatePath(`/os/${order.publicToken}`);
    return { success: true, id: order.id };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Não foi possível faturar e encerrar a OS.",
    };
  }
}

export async function sendServiceOrderMagicLinkEmailAction(
  serviceOrderId: string,
): Promise<ServiceOrderActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const order = await getServiceOrderById(serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  const [client, company] = await Promise.all([
    getClientContactInfoInternal(order.clientId, ctx.companyId),
    getCompanyById(ctx.companyId),
  ]);

  const toEmail = client?.email || client?.financialEmail;
  if (!toEmail) {
    return { error: "Este cliente não possui e-mail cadastrado." };
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const publicUrl = `${appUrl}/os/${order.publicToken}`;
  const companyName = company?.name ?? "Facila";

  try {
    await sendTransactionalEmail({
      to: toEmail,
      subject: `${order.code} — ${order.title} (${companyName})`,
      text: `Olá, ${client.name}!\n\nAcompanhe sua Ordem de Serviço ${order.code} (${order.title}) pelo link seguro:\n${publicUrl}\n\nAtenciosamente,\n${companyName}`,
      html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1d2732;">
        <div style="background:#003366;color:#fff;padding:18px 24px;border-radius:8px 8px 0 0;">
          <strong>${companyName}</strong> · ${order.code}
        </div>
        <div style="border:1px solid #dfe5eb;border-top:0;padding:24px;border-radius:0 0 8px 8px;">
          <p>Olá, <strong>${client.name}</strong>!</p>
          <p>Sua Ordem de Serviço <strong>${order.code} — ${order.title}</strong> está disponível para acompanhamento em tempo real (sem necessidade de login).</p>
          <p style="margin:24px 0;">
            <a href="${publicUrl}" style="background:#1976d2;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">
              Abrir Ordem de Serviço
            </a>
          </p>
          <p style="font-size:12px;color:#647383;">Ou copie o link: ${publicUrl}</p>
        </div>
      </div>`,
    });

    await createServiceOrderEventRecord({
      companyId: ctx.companyId,
      serviceOrderId: order.id,
      eventType: "quote_sent",
      visibility: "internal",
      actorUserId: ctx.userId,
      message: `Link mágico enviado por e-mail para ${toEmail}.`,
    });

    revalidatePath(`/service-orders/${order.id}`);
    return { success: true };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Não foi possível enviar o e-mail.",
    };
  }
}

export async function submitPublicQuoteDecisionAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const parsed = publicQuoteDecisionSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Preencha seu nome para confirmar." };
  }

  const order = await getServiceOrderByPublicToken(parsed.data.token);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  if (order.status !== "quote_pending" && order.status !== "awaiting_approval") {
    return { error: "Esta OS não está aguardando aprovação no momento." };
  }

  const hdrs = await headers();
  const forwarded = hdrs.get("x-forwarded-for") || hdrs.get("x-real-ip") || "unknown";
  const clientIp = forwarded.split(",")[0]?.trim() || "unknown";
  const now = new Date();

  const items = await listServiceOrderItems(order.id, order.companyId);
  const pendingItems = items.filter((i) => i.approvalStatus === "pending_customer");

  await db.transaction(async (tx) => {
    if (parsed.data.decision === "approve") {
      const nextStatus: ServiceOrderStatus =
        order.status === "awaiting_approval" ? "in_progress" : "scheduled";

      for (const item of pendingItems) {
        await updateServiceOrderItemRecord(
          item.id,
          order.companyId,
          { approvalStatus: "approved" },
          tx,
        );
      }

      await updateServiceOrderRecord(
        order.id,
        order.companyId,
        {
          status: nextStatus,
          quoteApprovedAt: now,
          quoteApprovedByName: parsed.data.approverName,
          quoteApprovedIp: clientIp,
          quoteRejectionReason: null,
        },
        tx,
      );

      await createServiceOrderEventRecord(
        {
          companyId: order.companyId,
          serviceOrderId: order.id,
          eventType: "quote_approved",
          visibility: "public",
          actorLabel: parsed.data.approverName,
          message: `Orçamento aprovado digitalmente por ${parsed.data.approverName}.`,
          payload: { ip: clientIp, nextStatus },
        },
        tx,
      );
    } else {
      for (const item of pendingItems) {
        await updateServiceOrderItemRecord(
          item.id,
          order.companyId,
          { approvalStatus: "rejected" },
          tx,
        );
      }

      const nextStatus: ServiceOrderStatus =
        order.status === "awaiting_approval" ? "in_progress" : "canceled";

      await updateServiceOrderRecord(
        order.id,
        order.companyId,
        {
          status: nextStatus,
          quoteRejectionReason: parsed.data.reason || "Recusado pelo cliente no portal.",
        },
        tx,
      );

      await createServiceOrderEventRecord(
        {
          companyId: order.companyId,
          serviceOrderId: order.id,
          eventType: "quote_rejected",
          visibility: "public",
          actorLabel: parsed.data.approverName,
          message: `Orçamento recusado por ${parsed.data.approverName}${parsed.data.reason ? `: ${parsed.data.reason}` : "."}`,
          payload: { ip: clientIp },
        },
        tx,
      );
    }
  });

  revalidatePath(`/os/${order.publicToken}`);
  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath("/service-orders");
  return { success: true };
}

export async function submitPublicRatingAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const parsed = publicServiceOrderRatingSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Selecione uma nota de 1 a 5 estrelas." };
  }

  const order = await getServiceOrderByPublicToken(parsed.data.token);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  await db.transaction(async (tx) => {
    await updateServiceOrderRecord(
      order.id,
      order.companyId,
      {
        customerRating: parsed.data.rating,
        customerFeedback: parsed.data.feedback ?? null,
      },
      tx,
    );

    await createServiceOrderEventRecord(
      {
        companyId: order.companyId,
        serviceOrderId: order.id,
        eventType: "rated",
        visibility: "public",
        actorLabel: "Cliente",
        message: `Cliente avaliou o atendimento com ${parsed.data.rating}/5 estrelas${parsed.data.feedback ? `: "${parsed.data.feedback}"` : "."}`,
        payload: { rating: parsed.data.rating },
      },
      tx,
    );
  });

  revalidatePath(`/os/${order.publicToken}`);
  revalidatePath(`/service-orders/${order.id}`);
  return { success: true };
}

export async function submitPublicAssetQrTicketAction(
  input: unknown,
): Promise<ServiceOrderActionState> {
  const parsed = publicQrAssetTicketSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Revise os dados do chamado.",
    };
  }

  const asset = await getAssetUnitByQrTokenInternal(parsed.data.qrToken);
  if (!asset || !asset.clientId) {
    return {
      error:
        "Este equipamento não está vinculado a um cliente ativo para abertura automática.",
    };
  }

  const [primaryAddress, reworkCandidate] = await Promise.all([
    asset.addressId
      ? Promise.resolve(null)
      : getPrimaryAddressForClientInternal(asset.clientId, asset.companyId),
    findRecentCompletedOrderForRework({
      companyId: asset.companyId,
      clientId: asset.clientId,
      primaryAssetUnitId: asset.id,
    }),
  ]);

  const now = new Date();
  const slaResponseHours = parsed.data.priority === "urgent" ? 2 : 4;
  const slaResolutionHours = parsed.data.priority === "urgent" ? 8 : 24;

  const created = await db.transaction(async (tx) => {
    const orderNumber = await allocateNextServiceOrderNumber(asset.companyId, tx);
    const code = formatServiceOrderCode(orderNumber);

    const order = await createServiceOrderRecord(
      {
        companyId: asset.companyId,
        orderNumber,
        code,
        title: `Chamado QR — ${asset.name}${asset.serialNumber ? ` (S/N ${asset.serialNumber})` : ""}`,
        description: `${parsed.data.description}\n\nSolicitante: ${parsed.data.requesterName}${parsed.data.requesterPhone ? ` (${parsed.data.requesterPhone})` : ""}`,
        clientId: asset.clientId!,
        addressId: asset.addressId ?? primaryAddress?.id ?? null,
        contractId: asset.contractId ?? null,
        primaryAssetUnitId: asset.id,
        typeId: null,
        assignedTechnicianId: null,
        status: "open",
        priority: parsed.data.priority,
        origin: "qr_portal",
        externalRef: asset.serialNumber ?? `QR:${asset.id.slice(0, 8)}`,
        slaResponseDueAt: new Date(now.getTime() + slaResponseHours * 3_600_000),
        slaResolutionDueAt: new Date(now.getTime() + slaResolutionHours * 3_600_000),
        scheduledStartAt: null,
        scheduledEndAt: null,
        estimatedDurationMinutes: 60,
        internalNotes: `Pré-chamado aberto via QR Code do equipamento ${asset.name}.`,
        reworkOfServiceOrderId: reworkCandidate?.id ?? null,
        createdByUserId: null,
      },
      tx,
    );

    await createServiceOrderEventRecord(
      {
        companyId: asset.companyId,
        serviceOrderId: order.id,
        eventType: "status_change",
        visibility: "public",
        actorLabel: parsed.data.requesterName,
        message: `Chamado ${code} aberto pelo cliente via QR Code do equipamento ${asset.name}.`,
        payload: { origin: "qr_portal", assetUnitId: asset.id },
      },
      tx,
    );

    return order;
  });

  revalidatePath("/service-orders");
  revalidatePath(`/qr/${parsed.data.qrToken}`);
  return {
    success: true,
    id: created.id,
    code: created.code,
    publicToken: created.publicToken,
  };
}
