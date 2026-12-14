import "server-only";

import crypto from "node:crypto";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";

import {
  computeInstallmentAmounts,
  computeProportionalOneTimeDiscount,
} from "@/lib/crm-helpers";
import { computeSalesOrderTotals } from "@/lib/inventory-math";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { createAccountReceivableInternal } from "@/server/dal/accounts-receivable";
import { getClientByIdInternal } from "@/server/dal/clients";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { getCrmOpportunityByIdInternal } from "@/server/dal/crm-opportunities";
import {
  createCrmOpportunityLinkInternal,
  listCrmOpportunityLinksByOpportunityId,
  listCrmOpportunityLinksByOpportunityIdInternal,
} from "@/server/dal/crm-opportunity-links";
import { listCrmProposalItemsInternal } from "@/server/dal/crm-proposal-items";
import { getCrmProposalByIdInternal } from "@/server/dal/crm-proposals";
import { createSalesOrderItemsBatch } from "@/server/dal/sales-order-items";
import {
  allocateNextSalesOrderNumber,
  createDraftSalesOrderInternal,
} from "@/server/dal/sales-orders";
import { allocateNextServiceOrderNumber } from "@/server/dal/service-order-sequences";
import { ensureDefaultStockLocationForCompany } from "@/server/dal/stock-locations";
import {
  CONTRACT_DOCUMENT_STATUS_LABELS,
  type ContractDocumentStatus,
} from "@/schemas/contract-documents";
import { listSignersByDocumentIdsInternal } from "@/server/dal/contract-document-signers";
import { listContractDocumentsByContractIdsInternal } from "@/server/dal/contract-documents";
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
  targetType: "sales_order" | "contract" | "service_order" | "account_receivable";
  targetId: string;
  proposalId: string | null;
  codeOrName: string;
  status: string;
  amount: number | null;
  invoiceStatus: string | null;
  paymentStatus: string | null;
  signatureStatus?: ContractDocumentStatus | null;
  signatureProgressLabel?: string | null;
  signatureHref?: string | null;
  href: string;
  createdAt: string;
};

export type OpportunityErpProgress = {
  links: ErpLinkedDocumentSummary[];
  hasOperationalDocument: boolean;
  hasAuthorizedInvoice: boolean;
  hasPaidReceivable: boolean;
};

function addMonthsUtc(baseDate: Date, months: number): Date {
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth() + months;
  const day = baseDate.getUTCDate();
  const candidate = new Date(Date.UTC(year, month, 1));
  const lastDay = new Date(Date.UTC(candidate.getUTCFullYear(), candidate.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(candidate.getUTCFullYear(), candidate.getUTCMonth(), Math.min(day, lastDay)));
}

function parseYmdUtc(ymd: string): Date | null {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Retorna resumo seguro de andamento Lead-to-Cash (Pedido / Contrato / OS / Recebível / NF / Pagamento)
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
  const directArIds = links
    .filter((l) => l.targetType === "account_receivable")
    .map((l) => l.targetId);

  const [salesRows, contractRows, serviceRows, directArRows] = await Promise.all([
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
    directArIds.length
      ? db
          .select({
            id: accountsReceivable.id,
            description: accountsReceivable.description,
            status: accountsReceivable.status,
            amount: accountsReceivable.amount,
            nfseStatus: accountsReceivable.nfseStatus,
            installmentNumber: accountsReceivable.installmentNumber,
            installmentTotal: accountsReceivable.installmentTotal,
          })
          .from(accountsReceivable)
          .where(
            and(
              eq(accountsReceivable.companyId, companyId),
              inArray(accountsReceivable.id, directArIds),
              isNull(accountsReceivable.archivedAt),
            ),
          )
      : Promise.resolve([]),
  ]);

  const productInvoiceIds = salesRows
    .map((s) => s.activeProductInvoiceId)
    .filter((id): id is string => Boolean(id));

  const [nfeRows, arSalesRows, arContractRows, arServiceRows, contractDocsRows] = await Promise.all([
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
    contractIds.length
      ? listContractDocumentsByContractIdsInternal(companyId, contractIds)
      : Promise.resolve([]),
  ]);

  const latestDocByContractId = new Map<string, (typeof contractDocsRows)[number]>();
  for (const docRow of contractDocsRows) {
    if (docRow.contractId && !latestDocByContractId.has(docRow.contractId)) {
      latestDocByContractId.set(docRow.contractId, docRow);
    }
  }
  const latestDocIds = [...latestDocByContractId.values()].map((d) => d.id);
  const latestDocSigners =
    latestDocIds.length > 0
      ? await listSignersByDocumentIdsInternal(companyId, latestDocIds)
      : [];
  const signerCountByDocId = new Map<string, { signed: number; total: number }>();
  for (const s of latestDocSigners) {
    const entry = signerCountByDocId.get(s.documentId) ?? { signed: 0, total: 0 };
    entry.total += 1;
    if (s.status === "signed") entry.signed += 1;
    signerCountByDocId.set(s.documentId, entry);
  }

  const salesById = new Map(salesRows.map((s) => [s.id, s] as const));
  const contractById = new Map(contractRows.map((c) => [c.id, c] as const));
  const serviceById = new Map(serviceRows.map((o) => [o.id, o] as const));
  const directArById = new Map(directArRows.map((a) => [a.id, a] as const));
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
        proposalId: link.proposalId ?? null,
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

      const latestDoc = latestDocByContractId.get(contract.id);
      const docCounts = latestDoc ? signerCountByDocId.get(latestDoc.id) : undefined;
      const signatureProgressLabel = latestDoc
        ? `${CONTRACT_DOCUMENT_STATUS_LABELS[latestDoc.status]}${
            docCounts && docCounts.total > 0 ? ` (${docCounts.signed}/${docCounts.total})` : ""
          }`
        : null;

      summaries.push({
        linkId: link.id,
        targetType: "contract",
        targetId: contract.id,
        proposalId: link.proposalId ?? null,
        codeOrName: contract.name,
        status: contract.status,
        amount: Number(contract.amount),
        invoiceStatus,
        paymentStatus,
        signatureStatus: latestDoc?.status ?? null,
        signatureProgressLabel,
        signatureHref: latestDoc ? `/contracts/documents/${latestDoc.id}` : null,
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
        proposalId: link.proposalId ?? null,
        codeOrName: `${os.code} · ${os.title}`,
        status: os.status,
        amount: null,
        invoiceStatus,
        paymentStatus,
        href: `/service-orders/${os.id}`,
        createdAt: link.createdAt.toISOString(),
      });
    } else if (link.targetType === "account_receivable") {
      const ar = directArById.get(link.targetId);
      if (!ar) continue;
      const invoiceStatus = ar.nfseStatus !== "none" ? ar.nfseStatus : null;
      if (ar.nfseStatus === "authorized") hasAuthorizedInvoice = true;
      if (ar.status === "paid") hasPaidReceivable = true;
      const installmentTag =
        ar.installmentNumber && ar.installmentTotal && ar.installmentTotal > 1
          ? ` (${ar.installmentNumber}/${ar.installmentTotal})`
          : "";

      summaries.push({
        linkId: link.id,
        targetType: "account_receivable",
        targetId: ar.id,
        proposalId: link.proposalId ?? null,
        codeOrName: `${ar.description}${installmentTag}`,
        status: ar.status,
        amount: Number(ar.amount),
        invoiceStatus,
        paymentStatus: ar.status,
        href: `/accounts-receivable/${ar.id}`,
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
 * Cria uma Ordem de Serviço inicial (ex.: Instalação/Execução pós-venda) diretamente a partir de uma
 * oportunidade ganha e vinculada ao cliente ERP.
 * Suporta escopo de itens (`all_one_time` | `services_only` | `selected_items`) para evitar duplicar
 * produtos que já foram convertidos em Pedido de Venda.
 */
export async function createServiceOrderFromCrmService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    proposalId?: string | null;
    title: string;
    description?: string | null;
    priority?: "low" | "normal" | "high" | "urgent";
    itemScope?: "all_one_time" | "services_only" | "selected_items";
    selectedProposalItemIds?: string[];
    allowDuplicate?: boolean;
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
    let proposalScopeSummary: string | null = null;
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
      proposalScopeSummary = proposal.scopeSummary ?? null;

      if (!input.allowDuplicate) {
        const existingLinks = await listCrmOpportunityLinksByOpportunityIdInternal(
          ctx.companyId,
          opp.id,
          tx,
        );
        const alreadyHasOs = existingLinks.some(
          (l) => l.targetType === "service_order" && l.proposalId === proposal.id,
        );
        if (alreadyHasOs) {
          return {
            success: false,
            code: "invalid_state",
            error:
              "Já existe uma Ordem de Serviço gerada a partir desta proposta. Marque a opção de criar nova OS caso realmente precise de outra.",
          };
        }
      }
    }

    const nextNumber = await allocateNextServiceOrderNumber(ctx.companyId, tx);
    const year = new Date().getFullYear();
    const code = `OS-${year}-${String(nextNumber).padStart(4, "0")}`;
    const publicToken = crypto.randomBytes(24).toString("hex");

    const defaultDesc = proposalScopeSummary
      ? `OS gerada a partir da negociação ganha "${opp.title}".\n\nLevantamento / Escopo:\n${proposalScopeSummary}`
      : `OS gerada a partir da negociação ganha "${opp.title}" no CRM.`;

    const [createdOs] = await tx
      .insert(serviceOrders)
      .values({
        companyId: ctx.companyId,
        orderNumber: nextNumber,
        code,
        title: input.title.trim() || `Instalação / Execução — ${opp.title}`,
        description: input.description?.trim() || defaultDesc,
        clientId: client.id,
        status: "open",
        priority: input.priority ?? "normal",
        origin: "manual",
        publicToken,
        createdByUserId: ctx.userId,
      })
      .returning();

    if (validatedProposalId) {
      const items = await listCrmProposalItemsInternal(ctx.companyId, validatedProposalId, tx);
      const scope = input.itemScope ?? "all_one_time";
      const selectedSet = new Set(input.selectedProposalItemIds ?? []);

      const copyable = items.filter((item) => {
        if (item.billingKind !== "one_time") return false;
        if (scope === "selected_items") {
          return selectedSet.has(item.id);
        }
        if (scope === "services_only") {
          return item.itemKind === "service" || item.itemKind === "custom";
        }
        return item.itemKind === "service" || item.itemKind === "product";
      });

      if (copyable.length > 0) {
        await tx.insert(serviceOrderItems).values(
          copyable.map((item) => ({
            companyId: ctx.companyId,
            serviceOrderId: createdOs.id,
            itemKind: item.itemKind === "product" ? ("product" as const) : ("service" as const),
            productId: item.itemKind === "product" ? (item.productId ?? null) : null,
            serviceCatalogId: item.itemKind === "service" ? (item.serviceCatalogId ?? null) : null,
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
        metadata: { serviceOrderId: createdOs.id, code, itemScope: input.itemScope ?? "all_one_time" },
      },
      tx,
    );

    return { success: true, serviceOrderId: createdOs.id, code, orderNumber: nextNumber };
  });
}

/**
 * Cria um Pedido de Venda em RASCUNHO (`status: "draft"`) com os itens de produto da proposta,
 * aplicando rateio proporcional de desconto (quando mista) e frete, sem baixar estoque nem emitir NF-e.
 */
export async function createDraftSalesOrderFromCrmService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    proposalId: string;
    allowDuplicate?: boolean;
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

    if (!input.allowDuplicate) {
      const existingLinks = await listCrmOpportunityLinksByOpportunityIdInternal(
        ctx.companyId,
        opp.id,
        tx,
      );
      const alreadyHasOrder = existingLinks.some(
        (l) => l.targetType === "sales_order" && l.proposalId === proposal.id,
      );
      if (alreadyHasOrder) {
        return {
          success: false,
          code: "invalid_state",
          error: "Já existe um Pedido de Venda gerado a partir desta proposta.",
        };
      }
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

    const productSubtotal = resolvedItems.reduce(
      (acc, { item }) => acc + Number(item.totalPrice || 0),
      0,
    );
    const oneTimeGlobalDiscount = Math.max(
      0,
      Number(proposal.discountAmount || 0) - Number(proposal.mrrDiscountAmount || 0),
    );
    const proportionalProductDiscount = computeProportionalOneTimeDiscount({
      subsetSubtotal: productSubtotal,
      totalOneTimeSubtotal: Number(proposal.oneTimeSubtotal || productSubtotal),
      oneTimeGlobalDiscount,
    });
    const freightAmount = Number(proposal.freightAmount || 0);

    const totals = computeSalesOrderTotals({
      items: resolvedItems.map(({ item }) => ({
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discount),
      })),
      freightAmount,
      insuranceAmount: 0,
      discountAmount: proportionalProductDiscount,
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
        freightMode: freightAmount > 0 ? "0" : "9",
        freightAmount,
        discountAmount: proportionalProductDiscount,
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
        metadata: {
          salesOrderId: createdOrder.id,
          orderNumber,
          proposalCode: proposal.code,
          discountApplied: proportionalProductDiscount,
          freightAmount,
        },
      },
      tx,
    );

    return { success: true, salesOrderId: createdOrder.id, orderNumber };
  });
}

/**
 * Faturamento direto de serviços avulsos em Contas a Receber (sem necessidade de OS prévia ou para cobrança antecipada).
 * Restrito ao Backoffice/Financeiro (`accounts-receivable:manage`) — bloqueado para `sales` e `technician`.
 */
export async function createDirectServiceReceivablesFromCrmService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    proposalId: string;
    firstDueDate: string;
    installmentsCount?: number;
    paymentMethod?: "pix" | "boleto" | "transfer" | "cash" | "credit_card" | "debit_card" | "other";
    description?: string | null;
    allowDuplicate?: boolean;
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; receivableIds: string[]; totalAmount: number; installmentsCount: number }
  | { success: false; error: string; code?: "forbidden" | "not_found" | "invalid_state" }
> {
  if (!can(ctx, "accounts-receivable:manage")) {
    throw new ForbiddenError();
  }

  await assertCrmEnabledForCompany(ctx.companyId);

  const firstDue = parseYmdUtc(input.firstDueDate);
  if (!firstDue) {
    return { success: false, code: "invalid_state", error: "Data do primeiro vencimento inválida." };
  }

  return db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, input.opportunityId, tx);
    if (!opp) return { success: false, code: "not_found", error: "Negociação não encontrada." };
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return {
        success: false,
        code: "forbidden",
        error: "Sem permissão para faturar esta negociação.",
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
        error: "Vincule ou conclua o cadastro do cliente no ERP antes de gerar o faturamento.",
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
      return { success: false, code: "invalid_state", error: "Proposta não encontrada para esta negociação." };
    }

    if (!input.allowDuplicate) {
      const existingLinks = await listCrmOpportunityLinksByOpportunityIdInternal(
        ctx.companyId,
        opp.id,
        tx,
      );
      const alreadyHasDirectAr = existingLinks.some(
        (l) => l.targetType === "account_receivable" && l.proposalId === proposal.id,
      );
      if (alreadyHasDirectAr) {
        return {
          success: false,
          code: "invalid_state",
          error: "Já existem títulos em Contas a Receber gerados diretamente desta proposta.",
        };
      }
    }

    const items = await listCrmProposalItemsInternal(ctx.companyId, proposal.id, tx);
    const serviceOrCustomItems = items.filter(
      (i) => i.billingKind === "one_time" && i.itemKind !== "product",
    );
    const hasProducts = items.some(
      (i) => i.billingKind === "one_time" && i.itemKind === "product" && i.productId,
    );

    if (serviceOrCustomItems.length === 0) {
      return {
        success: false,
        code: "invalid_state",
        error: "Esta proposta não possui serviços/itens avulsos para faturamento direto.",
      };
    }

    const serviceSubtotal = serviceOrCustomItems.reduce(
      (acc, i) => acc + Number(i.totalPrice || 0),
      0,
    );
    const oneTimeGlobalDiscount = Math.max(
      0,
      Number(proposal.discountAmount || 0) - Number(proposal.mrrDiscountAmount || 0),
    );
    const proportionalServiceDiscount = computeProportionalOneTimeDiscount({
      subsetSubtotal: serviceSubtotal,
      totalOneTimeSubtotal: Number(proposal.oneTimeSubtotal || serviceSubtotal),
      oneTimeGlobalDiscount,
    });
    const extraFreight = hasProducts ? 0 : Number(proposal.freightAmount || 0);
    const netServiceTotal = Math.max(
      0,
      Number((serviceSubtotal - proportionalServiceDiscount + extraFreight).toFixed(2)),
    );

    if (netServiceTotal <= 0) {
      return {
        success: false,
        code: "invalid_state",
        error: "O valor líquido dos serviços avulsos é zero.",
      };
    }

    const installmentsCount = Math.max(
      1,
      Math.min(36, input.installmentsCount ?? proposal.installmentsCount ?? 1),
    );
    const amounts = computeInstallmentAmounts(netServiceTotal, installmentsCount);
    const paymentMethod = (input.paymentMethod ?? proposal.paymentMethod ?? "boleto") as
      | "pix"
      | "boleto"
      | "transfer"
      | "cash"
      | "credit_card"
      | "debit_card"
      | "other";
    const today = new Date();
    const issueDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const competenceDate = new Date(Date.UTC(firstDue.getUTCFullYear(), firstDue.getUTCMonth(), 1));

    const baseDescription =
      input.description?.trim() ||
      `Serviços — ${proposal.code} (${opp.title})`.slice(0, 220);

    const itemSummaryNote = serviceOrCustomItems
      .map((i) => `• ${Number(i.quantity)} ${i.unit} × ${i.description}`)
      .join("\n");

    const createdIds: string[] = [];
    for (let idx = 0; idx < amounts.length; idx += 1) {
      const dueDate = addMonthsUtc(firstDue, idx);
      const created = await createAccountReceivableInternal(
        ctx.companyId,
        {
          clientId: client.id,
          origin: "manual",
          installmentNumber: idx + 1,
          installmentTotal: amounts.length,
          description:
            amounts.length > 1
              ? `${baseDescription} (${idx + 1}/${amounts.length})`
              : baseDescription,
          amount: amounts[idx]!,
          competenceDate,
          issueDate,
          dueDate,
          paymentMethod,
          notes: `Gerado a partir da proposta ${proposal.code}.\n${itemSummaryNote}`,
        },
        tx,
      );
      createdIds.push(created.id);

      await createCrmOpportunityLinkInternal(
        ctx.companyId,
        {
          opportunityId: opp.id,
          targetType: "account_receivable",
          targetId: created.id,
          proposalId: proposal.id,
          createdByUserId: ctx.userId,
        },
        tx,
      );
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: account.id,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "erp_direct_service_billed",
        summary: `Faturamento direto de serviços criado em Contas a Receber (${amounts.length} parcela(s), total R$ ${netServiceTotal.toFixed(2)}) a partir da proposta ${proposal.code}.`,
        metadata: {
          proposalId: proposal.id,
          receivableIds: createdIds,
          totalAmount: netServiceTotal,
          installmentsCount: amounts.length,
        },
      },
      tx,
    );

    return {
      success: true,
      receivableIds: createdIds,
      totalAmount: netServiceTotal,
      installmentsCount: amounts.length,
    };
  });
}

/**
 * Vincula um documento operacional do ERP (Pedido, Contrato, OS ou Conta a Receber) a uma oportunidade ganha do CRM.
 */
export async function linkErpDocumentToOpportunityService(
  ctx: CompanyContext,
  input: {
    opportunityId: string;
    targetType: "sales_order" | "contract" | "service_order" | "account_receivable";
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
  if (input.targetType === "account_receivable" && !can(ctx, "accounts-receivable:manage")) {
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
    } else if (input.targetType === "account_receivable") {
      const [ar] = await tx
        .select({ id: accountsReceivable.id, clientId: accountsReceivable.clientId })
        .from(accountsReceivable)
        .where(
          and(
            eq(accountsReceivable.id, input.targetId),
            eq(accountsReceivable.companyId, ctx.companyId),
            isNull(accountsReceivable.archivedAt),
          ),
        )
        .limit(1);
      if (!ar || ar.clientId !== account.clientId) {
        return {
          success: false,
          code: "not_found",
          error: "Título a receber não encontrado para o cliente desta negociação.",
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
