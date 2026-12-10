import "server-only";

import {
  computeServiceOrdersAnalytics,
  type ServiceOrdersAnalyticsSummary,
} from "@/lib/service-orders-analytics";
import { listClientOptions } from "@/server/dal/clients";
import { listMembersWithCompensationInternal } from "@/server/dal/company-members";
import { requireCompanyContext } from "@/server/dal/context";
import { listActiveContractsForBilling } from "@/server/dal/contracts";
import { listCompanyServiceOrderItemsByOrderIds } from "@/server/dal/service-order-items";
import { listServiceOrdersForAnalytics } from "@/server/dal/service-orders";

export async function loadCompanyServiceOrdersAnalytics(
  periodDays: number,
): Promise<ServiceOrdersAnalyticsSummary> {
  const ctx = await requireCompanyContext();
  const safeDays = [30, 90, 180, 365].includes(periodDays) ? periodDays : 90;
  const since = new Date(Date.now() - safeDays * 86_400_000);

  const [orders, allItems, activeContracts, clients, members] = await Promise.all([
    listServiceOrdersForAnalytics(since),
    listCompanyServiceOrderItemsByOrderIds(),
    listActiveContractsForBilling(),
    listClientOptions(),
    listMembersWithCompensationInternal(ctx.companyId),
  ]);

  const orderIdSet = new Set(orders.map((o) => o.id));
  const clientNameById = new Map(clients.map((c) => [c.id, c.name] as const));

  const periodItems = allItems
    .filter((i) => orderIdSet.has(i.serviceOrderId))
    .map((i) => ({
      serviceOrderId: i.serviceOrderId,
      itemKind: i.itemKind,
      productId: i.productId,
      description: i.description,
      quantity: Number(i.quantity),
      unitCost: Number(i.unitCost),
      totalPrice: Number(i.totalPrice),
      billingMode: i.billingMode,
      approvalStatus: i.approvalStatus,
    }));

  return computeServiceOrdersAnalytics({
    periodDays: safeDays,
    orders: orders.map((o) => ({
      id: o.id,
      code: o.code,
      status: o.status,
      clientId: o.clientId,
      contractId: o.contractId,
      assignedTechnicianId: o.assignedTechnicianId,
      createdAt: o.createdAt,
      checkedInAt: o.checkedInAt,
      completedAt: o.completedAt,
      slaResolutionDueAt: o.slaResolutionDueAt,
      laborMinutes: o.laborMinutes,
      quoteApprovedAt: o.quoteApprovedAt,
      quoteRejectionReason: o.quoteRejectionReason,
      customerRating: o.customerRating,
      reworkOfServiceOrderId: o.reworkOfServiceOrderId,
    })),
    items: periodItems,
    contracts: activeContracts.map((c) => ({
      id: c.id,
      name: c.name,
      clientId: c.clientId,
      clientName: clientNameById.get(c.clientId) ?? "Cliente",
      monthlyAmount: Number(c.amount),
    })),
    technicians: members.map((m) => ({
      userId: m.userId,
      name: m.userName || m.userEmail,
      hourlyCost: m.hourlyCost ? Number(m.hourlyCost) : 65,
    })),
  });
}
