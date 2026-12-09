import "server-only";

import crypto from "node:crypto";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";

import { computeSalesOrderTotals } from "@/lib/inventory-math";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { getCrmOpportunityByIdInternal } from "@/server/dal/crm-opportunities";
import {
  createCrmOpportunityLinkInternal,
  listCrmOpportunityLinksByOpportunityId,
} from "@/server/dal/crm-opportunity-links";
import { listCrmProposalItemsInternal } from "@/server/dal/crm-proposal-items";
import { getCrmProposalByIdInternal } from "@/server/dal/crm-proposals";
import { getClientByIdInternal } from "@/server/dal/clients";
import { createSalesOrderItemsBatch } from "@/server/dal/sales-order-items";
import {
  allocateNextSalesOrderNumber,
  createDraftSalesOrderInternal,
} from "@/server/dal/sales-orders";
import { allocateNextServiceOrderNumber } from "@/server/dal/service-order-sequences";
import { ensureDefaultStockLocationForCompany } from "@/server/dal/stock-locations";
import { db } from "@/server/db";
import {
  accountsReceivable,
  assetUnits,
  contracts,
  productInvoices,
  products,
  salesOrders,
  serviceOrderEvents,
  serviceOrderItems,
  serviceOrders,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type ErpLinkedDocumentSummary = {
  linkId: string;
  targetType: "sales_order" | "contract" | "service_order";
  targetId: string;
  codeOrName: string;
  status: string;
  amount: number | null;
  invoiceStatus: string | null;
  paymentStatus: string | null;
  href: string;
  createdAt: string;
};

export type OpportunityErpProgress = {
  links: ErpLinkedDocumentSummary[];
  hasOperationalDocument: boolean;
  hasAuthorizedInvoice: boolean;
  hasPaidReceivable: boolean;
};

/**
 * Retorna resumo seguro de andamento Lead-to-Cash (Pedido / Contrato / OS / NF / Pagamento)
 * sem expor dados financeiros detalhados de tesouraria ou caixa.
 */
export async function getOpportunityErpProgress(
  companyId: string,
  opportunityId: string,
): Promise<OpportunityErpProgress> {
  const links = await listCrmOpportunityLinksByOpportunityId(opportunityId);
  if (links.length === 0) {
    return {
      links: [],
      hasOperationalDocument: false,
      hasAuthorizedInvoice: false,
      hasPaidReceivable: false,
    };
  }

  const salesIds = links.filter((l) => l.targetType === "sales_order").map((l) => l.targetId);
  const contractIds = links.filter((l) => l.targetType === "contract").map((l) => l.targetId);
  const serviceIds = links.filter((l) => l.targetType === "service_order").map((l) => l.targetId);

  const [salesRows, contractRows, serviceRows] = await Promise.all([
    salesIds.length
      ? db
          .select({
            id: salesOrders.id,
            orderNumber: salesOrders.orderNumber,
            status: salesOrders.status,
            totalOrderAmount: salesOrders.totalOrderAmount,
            activeProductInvoiceId: salesOrders.activeProductInvoiceId,
          })
          .from(salesOrders)
          .where(and(eq(salesOrders.companyId, companyId), inArray(salesOrders.id, salesIds)))
      : Promise.resolve([]),
    contractIds.length
      ? db
          .select({
            id: contracts.id,
            name: contracts.name,
            status: contracts.status,
            amount: contracts.amount,
          })
          .from(contracts)
          .where(and(eq(contracts.companyId, companyId), inArray(contracts.id, contractIds)))
      : Promise.resolve([]),
    serviceIds.length
      ? db
          .select({
            id: serviceOrders.id,
            code: serviceOrders.code,
            title: serviceOrders.title,
            status: serviceOrders.status,
          })
          .from(serviceOrders)
          .where(and(eq(serviceOrders.companyId, companyId), inArray(serviceOrders.id, serviceIds)))
      : Promise.resolve([]),
  ]);

  const productInvoiceIds = salesRows
    .map((s) => s.activeProductInvoiceId)
    .filter((id): id is string => Boolean(id));

  const [nfeRows, arSalesRows, arContractRows, arServiceRows] = await Promise.all([
    productInvoiceIds.length
      ? db
          .select({ id: productInvoices.id, status: productInvoices.status })
          .from(productInvoices)
          .where(
            and(
              eq(productInvoices.companyId, companyId),
              inArray(productInvoices.id, productInvoiceIds),
            ),
          )
      : Promise.resolve([]),
    salesIds.length
      ? db
          .select({
            salesOrderId: accountsReceivable.salesOrderId,
            status: accountsReceivable.status,
            nfseStatus: accountsReceivable.nfseStatus,
          })
          .from(accountsReceivable)
          .where(
            and(
              eq(accountsReceivable.companyId, companyId),
              inArray(accountsReceivable.salesOrderId, salesIds),
              ne(accountsReceivable.status, "canceled"),
            ),
          )
      : Promise.resolve([]),
    contractIds.length
      ? db
          .select({
            contractId: accountsReceivable.contractId,
            status: accountsReceivable.status,
            nfseStatus: accountsReceivable.nfseStatus,
          })
          .from(accountsReceivable)
          .where(
            and(
              eq(accountsReceivable.companyId, companyId),
              inArray(accountsReceivable.contractId, contractIds),
              ne(accountsReceivable.status, "canceled"),
            ),
          )
      : Promise.resolve([]),
    serviceIds.length
      ? db
          .select({
            serviceOrderId: accountsReceivable.serviceOrderId,
            status: accountsReceivable.status,
            nfseStatus: accountsReceivable.nfseStatus,
          })
          .from(accountsReceivable)
          .where(
            and(
              eq(accountsReceivable.companyId, companyId),
              inArray(accountsReceivable.serviceOrderId, serviceIds),
              ne(accountsReceivable.status, "canceled"),
            ),
          )
      : Promise.resolve([]),
  ]);

  const salesById = new Map(salesRows.map((s) => [s.id, s] as const));
  const contractById = new Map(contractRows.map((c) => [c.id, c] as const));
  const serviceById = new Map(serviceRows.map((o) => [o.id, o] as const));
  const nfeById = new Map(nfeRows.map((n) => [n.id, n.status] as const));

  const summarizePayment = (statuses: string[]): string | null => {
    if (statuses.length === 0) return null;
    if (statuses.every((s) => s === "paid")) return "paid";
    if (statuses.some((s) => s === "paid" || s === "partially_paid")) return "partially_paid";
    return "pending";
  };

  let hasAuthorizedInvoice = false;
  let hasPaidReceivable = false;

  const summaries: ErpLinkedDocumentSummary[] = [];

  for (const link of links) {
    if (link.targetType === "sales_order") {
      const order = salesById.get(link.targetId);
      if (!order) continue;
      const invoiceStatus = order.activeProductInvoiceId
        ? (nfeById.get(order.activeProductInvoiceId) ?? null)
        : null;
      const arStatuses = arSalesRows
        .filter((a) => a.salesOrderId === order.id)
        .map((a) => a.status);
      const paymentStatus = summarizePayment(arStatuses);
      if (invoiceStatus === "authorized" || order.status === "invoiced") {
        hasAuthorizedInvoice = true;
      }
      if (paymentStatus === "paid") hasPaidReceivable = true;

      summaries.push({
        linkId: link.id,
        targetType: "sales_order",
        targetId: order.id,
        codeOrName: `Pedido #${order.orderNumber}`,
        status: order.status,
        amount: Number(order.totalOrderAmount),
        invoiceStatus,
        paymentStatus,
        href: `/sales`,
        createdAt: link.createdAt.toISOString(),
      });
    } else if (link.targetType === "contract") {
      const contract = contractById.get(link.targetId);
      if (!contract) continue;
      const ars = arContractRows.filter((a) => a.contractId === contract.id);
      const invoiceStatus = ars.some((a) => a.nfseStatus === "authorized")
        ? "authorized"
        : ars.some((a) => a.nfseStatus === "pending")
          ? "pending"
          : null;
      const paymentStatus = summarizePayment(ars.map((a) => a.status));
      if (invoiceStatus === "authorized") hasAuthorizedInvoice = true;
      if (paymentStatus === "paid") hasPaidReceivable = true;

      summaries.push({
        linkId: link.id,
        targetType: "contract",
        targetId: contract.id,
        codeOrName: contract.name,
        status: contract.status,
        amount: Number(contract.amount),
        invoiceStatus,
        paymentStatus,
        href: `/contracts/${contract.id}`,
        createdAt: link.createdAt.toISOString(),
      });
    } else if (link.targetType === "service_order") {
      const os = serviceById.get(link.targetId);
      if (!os) continue;
      const ars = arServiceRows.filter((a) => a.serviceOrderId === os.id);
      const invoiceStatus =
        os.status === "invoiced" || ars.some((a) => a.nfseStatus === "authorized")
          ? "authorized"
          : null;
      const paymentStatus = summarizePayment(ars.map((a) => a.status));
      if (invoiceStatus === "authorized") hasAuthorizedInvoice = true;
      if (paymentStatus === "paid") hasPaidReceivable = true;

      summaries.push({
        linkId: link.id,
        targetType: "service_order",
        targetId: os.id,
        codeOrName: `${os.code} · ${os.title}`,
        status: os.status,
        amount: null,
        invoiceStatus,
        paymentStatus,
        href: `/service-orders/${os.id}`,
        createdAt: link.createdAt.toISOString(),
      });
    }
  }

  return {
    links: summaries,
    hasOperationalDocument: summaries.length > 0,
    hasAuthorizedInvoice,
    hasPaidReceivable,
  };
}

export type Client360Summary = {
  clientId: string;
  activeContractsCount: number;
  activeContractsMrr: number;
  assetsCount: number;
  salesOrdersCount: number;
  serviceOrdersCount: number;
  paymentHealth: "ok" | "overdue" | "none";
  overdueCount: number;
  lastOrderOrInvoiceAt: string | null;
};

/**
 * Visão 360° segura do cliente vinculado para exibição dentro da Ficha Comercial do CRM.
 * Para o papel `sales`, mostra apenas indicadores semafóricos de adimplência/carteira
 * sem vazar extratos ou caixa da empresa.
 */
export async function getClient360SummaryInternal(
  companyId: string,
  clientId: string,
): Promise<Client360Summary> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [contractRows, assetRows, salesRows, osRows, arRows] = await Promise.all([
    db
      .select({ status: contracts.status, amount: contracts.amount })
      .from(contracts)
      .where(
        and(
          eq(contracts.companyId, companyId),
          eq(contracts.clientId, clientId),
          isNull(contracts.archivedAt),
        ),
      ),
    db
      .select({ id: assetUnits.id })
      .from(assetUnits)
      .where(and(eq(assetUnits.companyId, companyId), eq(assetUnits.clientId, clientId))),
    db
      .select({ id: salesOrders.id, createdAt: salesOrders.createdAt })
      .from(salesOrders)
      .where(
        and(
          eq(salesOrders.companyId, companyId),
          eq(salesOrders.clientId, clientId),
          isNull(salesOrders.archivedAt),
        ),
      )
      .orderBy(desc(salesOrders.createdAt)),
    db
      .select({ id: serviceOrders.id, createdAt: serviceOrders.createdAt })
      .from(serviceOrders)
      .where(
        and(
          eq(serviceOrders.companyId, companyId),
          eq(serviceOrders.clientId, clientId),
          isNull(serviceOrders.archivedAt),
        ),
      )
      .orderBy(desc(serviceOrders.createdAt)),
    db
      .select({
        status: accountsReceivable.status,
        dueDate: accountsReceivable.dueDate,
        createdAt: accountsReceivable.createdAt,
      })
      .from(accountsReceivable)
      .where(
        and(
          eq(accountsReceivable.companyId, companyId),
          eq(accountsReceivable.clientId, clientId),
          isNull(accountsReceivable.archivedAt),
          ne(accountsReceivable.status, "canceled"),
        ),
      )
      .orderBy(desc(accountsReceivable.createdAt)),
  ]);

  const activeContracts = contractRows.filter((c) => c.status === "active");
  const activeContractsMrr = activeContracts.reduce((acc, c) => acc + Number(c.amount || 0), 0);

  const overdueCount = arRows.filter(
    (a) =>
      (a.status === "pending" || a.status === "partially_paid") &&
      a.dueDate &&
      a.dueDate.getTime() < today.getTime(),
  ).length;

  const paymentHealth: "ok" | "overdue" | "none" =
    overdueCount > 0 ? "overdue" : arRows.length > 0 ? "ok" : "none";

  const candidateDates = [
    salesRows[0]?.createdAt,
    osRows[0]?.createdAt,
    arRows[0]?.createdAt,
  ].filter((d): d is Date => Boolean(d));
  candidateDates.sort((a, b) => b.getTime() - a.getTime());

  return {
    clientId,
    activeContractsCount: activeContracts.length,
    activeContractsMrr,
    assetsCount: assetRows.length,
    salesOrdersCount: salesRows.length,
    serviceOrdersCount: osRows.length,
    paymentHealth,
    overdueCount,
    lastOrderOrInvoiceAt: candidateDates[0] ? candidateDates[0].toISOString() : null,
  };
}

/**
 * Cria uma Ordem de Serviço inicial (ex.: Instalação pós-venda) diretamente a partir de uma
 * oportunidade ganha e vinculada ao cliente ERP, já colocando o trabalho na fila da equipe técnica.
 */
export async function createServiceOrderFromCrmService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    proposalId?: string | null;
    title: string;
    description?: string | null;
    priority?: "low" | "normal" | "high" | "urgent";
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; serviceOrderId: string; code: string; orderNumber: number }
  | { success: false; error: string; code?: "forbidden" | "not_found" | "invalid_state" }
> {
  if (!can(ctx, "crm:handoff:service-order") && !can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  await assertCrmEnabledForCompany(ctx.companyId);

  return db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, input.opportunityId, tx);
    if (!opp) return { success: false, code: "not_found", error: "Negociação não encontrada." };
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return {
        success: false,
        code: "forbidden",
        error: "Você não tem permissão para abrir OS em negociação de outro responsável.",
      };
    }
    if (opp.status !== "won") {
      return {
        success: false,
        code: "invalid_state",
        error: "A negociação precisa estar marcada como ganha.",
      };
    }

    const account = await getCrmAccountByIdInternal(ctx.companyId, opp.accountId, tx);
    if (!account?.clientId) {
      return {
        success: false,
        code: "invalid_state",
        error: "Vincule ou conclua o cadastro do cliente no ERP antes de abrir a OS.",
      };
    }

    const client = await getClientByIdInternal(ctx.companyId, account.clientId, tx);
    if (!client || client.archivedAt) {
      return {
        success: false,
        code: "invalid_state",
        error: "Cliente vinculado não está ativo no ERP.",
      };
    }

    let validatedProposalId: string | null = null;
    if (input.proposalId) {
      const proposal = await getCrmProposalByIdInternal(ctx.companyId, input.proposalId, tx);
      if (!proposal || proposal.opportunityId !== opp.id) {
        return {
          success: false,
          code: "invalid_state",
          error: "Proposta informada não pertence a esta negociação.",
        };
      }
      validatedProposalId = proposal.id;
    }

    // Alocação atômica via DAL (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`) na mesma transação
    const nextNumber = await allocateNextServiceOrderNumber(ctx.companyId, tx);

    const year = new Date().getFullYear();
    const code = `OS-${year}-${String(nextNumber).padStart(4, "0")}`;
    const publicToken = crypto.randomBytes(24).toString("hex");

    const [createdOs] = await tx
      .insert(serviceOrders)
      .values({
        companyId: ctx.companyId,
        orderNumber: nextNumber,
        code,
        title: input.title.trim() || `Instalação / Execução — ${opp.title}`,
        description:
          input.description?.trim() ||
          `OS gerada a partir da negociação ganha "${opp.title}" no CRM.`,
        clientId: client.id,
        status: "open",
        priority: input.priority ?? "normal",
        origin: "manual",
        publicToken,
        createdByUserId: ctx.userId,
      })
      .returning();

    // Se houver proposta selecionada, copia itens de serviço/produto avulsos para a OS
    if (validatedProposalId) {
      const items = await listCrmProposalItemsInternal(ctx.companyId, validatedProposalId, tx);
      const copyable = items.filter(
        (item) =>
          item.billingKind === "one_time" &&
          (item.itemKind === "service" || item.itemKind === "product"),
      );
      if (copyable.length > 0) {
        await tx.insert(serviceOrderItems).values(
          copyable.map((item) => ({
            companyId: ctx.companyId,
            serviceOrderId: createdOs.id,
            itemKind: item.itemKind === "service" ? ("service" as const) : ("product" as const),
            productId: item.productId ?? null,
            serviceCatalogId: item.serviceCatalogId ?? null,
            description: item.description,
            unit: item.unit,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            totalPrice: item.totalPrice,
            billingMode: "billable_now" as const,
            approvalStatus: "approved" as const,
          })),
        );
      }
    }

    await tx.insert(serviceOrderEvents).values({
      companyId: ctx.companyId,
      serviceOrderId: createdOs.id,
      eventType: "status_change",
      visibility: "internal",
      actorUserId: ctx.userId,
      actorLabel: actorLabel ?? "CRM",
      message: `OS aberta a partir do CRM (negociação "${opp.title}").`,
    });

    await createCrmOpportunityLinkInternal(
      ctx.companyId,
      {
        opportunityId: opp.id,
        targetType: "service_order",
        targetId: createdOs.id,
        proposalId: validatedProposalId,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: account.id,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "erp_service_order_created",
        summary: `Ordem de Serviço ${code} aberta na fila operacional a partir do CRM.`,
        metadata: { serviceOrderId: createdOs.id, code },
      },
      tx,
    );

    return { success: true, serviceOrderId: createdOs.id, code, orderNumber: nextNumber };
  });
}

/**
 * Cria um Pedido de Venda em RASCUNHO (`status: "draft"`) com os itens de produto da proposta,
 * sem baixar estoque, sem emitir NF-e e sem gerar recebível — pronto para conferência em `/sales`.
 */
export async function createDraftSalesOrderFromCrmService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    proposalId: string;
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; salesOrderId: string; orderNumber: number }
  | { success: false; error: string; code?: "forbidden" | "not_found" | "invalid_state" }
> {
  if (!can(ctx, "crm:handoff:sales-order") && !can(ctx, "sales-orders:manage")) {
    throw new ForbiddenError();
  }

  await assertCrmEnabledForCompany(ctx.companyId);

  return db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, input.opportunityId, tx);
    if (!opp) return { success: false, code: "not_found", error: "Negociação não encontrada." };
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return {
        success: false,
        code: "forbidden",
        error: "Você não tem permissão para gerar pedido em negociação de outro responsável.",
      };
    }
    if (opp.status !== "won") {
      return {
        success: false,
        code: "invalid_state",
        error: "A negociação precisa estar marcada como ganha.",
      };
    }

    const account = await getCrmAccountByIdInternal(ctx.companyId, opp.accountId, tx);
    if (!account?.clientId) {
      return {
        success: false,
        code: "invalid_state",
        error: "Vincule ou conclua o cadastro do cliente no ERP antes de gerar o pedido.",
      };
    }

    const client = await getClientByIdInternal(ctx.companyId, account.clientId, tx);
    if (!client || client.archivedAt) {
      return {
        success: false,
        code: "invalid_state",
        error: "Cliente vinculado não está ativo no ERP.",
      };
    }

    const proposal = await getCrmProposalByIdInternal(ctx.companyId, input.proposalId, tx);
    if (!proposal || proposal.opportunityId !== opp.id) {
      return { success: false, error: "Proposta não encontrada para esta negociação." };
    }

    const items = await listCrmProposalItemsInternal(ctx.companyId, proposal.id, tx);
    const productItems = items.filter(
      (i) => i.itemKind === "product" && i.productId && i.billingKind === "one_time",
    );

    if (productItems.length === 0) {
      return {
        success: false,
        error:
          "Esta proposta não possui itens vinculados ao catálogo de Produtos. Abra o módulo de Pedidos de Venda manualmente.",
      };
    }

    const productIds = productItems.map((i) => i.productId!);
    const productRows = await tx
      .select()
      .from(products)
      .where(and(eq(products.companyId, ctx.companyId), inArray(products.id, productIds)));
    const productMap = new Map(productRows.map((p) => [p.id, p] as const));

    const resolvedItems = productItems
      .map((item) => {
        const prod = productMap.get(item.productId!);
        if (!prod) return null;
        return { item, prod };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (resolvedItems.length === 0) {
      return { success: false, error: "Os produtos desta proposta não foram encontrados no catálogo." };
    }

    const totals = computeSalesOrderTotals({
      items: resolvedItems.map(({ item }) => ({
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discount),
      })),
      freightAmount: 0,
      insuranceAmount: 0,
      discountAmount: Number(proposal.discountAmount),
      otherAmount: 0,
    });

    const orderNumber = await allocateNextSalesOrderNumber(ctx.companyId, tx);
    const defaultLocation = await ensureDefaultStockLocationForCompany(ctx.companyId, tx);

    const createdOrder = await createDraftSalesOrderInternal(
      ctx.companyId,
      {
        clientId: account.clientId,
        stockLocationId: defaultLocation?.id ?? null,
        operationType: "sale",
        natOp: "Venda de mercadoria",
        freightMode: "9",
        discountAmount: Number(proposal.discountAmount),
        paymentMethod: proposal.paymentMethod,
        installmentsCount: proposal.installmentsCount,
        notes: `Rascunho gerado a partir da proposta ${proposal.code} (CRM: ${opp.title}).`,
        orderNumber,
        totalProductsAmount: totals.totalProductsAmount,
        totalOrderAmount: totals.totalOrderAmount,
      },
      tx,
    );

    await createSalesOrderItemsBatch(
      resolvedItems.map(({ item, prod }, idx) => ({
        companyId: ctx.companyId,
        salesOrderId: createdOrder.id,
        productId: prod.id,
        lineNumber: idx + 1,
        sku: prod.sku,
        description: prod.name,
        ncm: prod.ncm,
        cest: prod.cest,
        cfop: prod.cfopInternal,
        unit: prod.unit,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        unitCost: Number(prod.costPrice),
        discount: Number(item.discount),
        totalPrice: totals.itemTotals[idx]!,
        serialNumbers: [],
        fiscalSnapshot: {
          origin: prod.origin,
          csosn: prod.csosn,
          icmsCst: prod.icmsCst,
        },
      })),
      tx,
    );

    await createCrmOpportunityLinkInternal(
      ctx.companyId,
      {
        opportunityId: opp.id,
        targetType: "sales_order",
        targetId: createdOrder.id,
        proposalId: proposal.id,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: account.id,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "erp_sales_order_draft_created",
        summary: `Pedido de Venda #${orderNumber} criado em rascunho a partir da proposta ${proposal.code}.`,
        metadata: { salesOrderId: createdOrder.id, orderNumber, proposalCode: proposal.code },
      },
      tx,
    );

    return { success: true, salesOrderId: createdOrder.id, orderNumber };
  });
}

/**
 * Vincula um documento operacional do ERP (Pedido, Contrato ou OS) a uma oportunidade ganha do CRM,
 * validando permissão por destino, escopo da negociação, pertencimento ao tenant e ao cliente vinculado.
 */
export async function linkErpDocumentToOpportunityService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    targetType: "sales_order" | "contract" | "service_order";
    targetId: string;
    proposalId?: string | null;
  },
): Promise<
  | { success: true }
  | { success: false; error: string; code?: "forbidden" | "not_found" | "invalid_state" }
> {
  if (input.targetType === "contract" && !can(ctx, "contracts:manage")) {
    throw new ForbiddenError();
  }
  if (
    input.targetType === "sales_order" &&
    !can(ctx, "crm:handoff:sales-order") &&
    !can(ctx, "sales-orders:manage")
  ) {
    throw new ForbiddenError();
  }
  if (
    input.targetType === "service_order" &&
    !can(ctx, "crm:handoff:service-order") &&
    !can(ctx, "service-orders:manage")
  ) {
    throw new ForbiddenError();
  }

  await assertCrmEnabledForCompany(ctx.companyId);

  return db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, input.opportunityId, tx);
    if (!opp) {
      return { success: false, code: "not_found", error: "Negociação não encontrada." };
    }
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return {
        success: false,
        code: "forbidden",
        error: "Você não tem permissão para vincular documentos em negociação de outro responsável.",
      };
    }
    if (opp.status !== "won") {
      return {
        success: false,
        code: "invalid_state",
        error: "Apenas negociações ganhas podem ser vinculadas a documentos do ERP.",
      };
    }

    const account = await getCrmAccountByIdInternal(ctx.companyId, opp.accountId, tx);
    if (!account?.clientId) {
      return {
        success: false,
        code: "invalid_state",
        error: "A negociação precisa estar vinculada a um cliente ativo no ERP.",
      };
    }

    if (input.proposalId) {
      const proposal = await getCrmProposalByIdInternal(ctx.companyId, input.proposalId, tx);
      if (!proposal || proposal.opportunityId !== opp.id) {
        return {
          success: false,
          code: "invalid_state",
          error: "Proposta informada não pertence a esta negociação.",
        };
      }
    }

    // Valida existência, tenant e mesmo cliente do documento destino
    if (input.targetType === "contract") {
      const [contract] = await tx
        .select({ id: contracts.id, clientId: contracts.clientId })
        .from(contracts)
        .where(
          and(
            eq(contracts.id, input.targetId),
            eq(contracts.companyId, ctx.companyId),
            isNull(contracts.archivedAt),
          ),
        )
        .limit(1);
      if (!contract || contract.clientId !== account.clientId) {
        return {
          success: false,
          code: "not_found",
          error: "Contrato não encontrado para o cliente desta negociação.",
        };
      }
    } else if (input.targetType === "sales_order") {
      const [order] = await tx
        .select({ id: salesOrders.id, clientId: salesOrders.clientId })
        .from(salesOrders)
        .where(
          and(
            eq(salesOrders.id, input.targetId),
            eq(salesOrders.companyId, ctx.companyId),
            isNull(salesOrders.archivedAt),
          ),
        )
        .limit(1);
      if (!order || order.clientId !== account.clientId) {
        return {
          success: false,
          code: "not_found",
          error: "Pedido de venda não encontrado para o cliente desta negociação.",
        };
      }
    } else if (input.targetType === "service_order") {
      const [os] = await tx
        .select({ id: serviceOrders.id, clientId: serviceOrders.clientId })
        .from(serviceOrders)
        .where(
          and(
            eq(serviceOrders.id, input.targetId),
            eq(serviceOrders.companyId, ctx.companyId),
            isNull(serviceOrders.archivedAt),
          ),
        )
        .limit(1);
      if (!os || os.clientId !== account.clientId) {
        return {
          success: false,
          code: "not_found",
          error: "Ordem de serviço não encontrada para o cliente desta negociação.",
        };
      }
    }

    await createCrmOpportunityLinkInternal(
      ctx.companyId,
      {
        opportunityId: opp.id,
        targetType: input.targetType,
        targetId: input.targetId,
        proposalId: input.proposalId ?? null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    return { success: true };
  });
}
