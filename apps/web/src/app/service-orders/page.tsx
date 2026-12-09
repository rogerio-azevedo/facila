import { redirect } from "next/navigation";

import { ServiceOrdersWorkspace } from "@/components/service-orders/service-orders-workspace";
import { parseServiceOrderListQuery } from "@/schemas/service-orders";
import { listAddressesByIds } from "@/server/dal/addresses";
import { listAssetUnits } from "@/server/dal/asset-units";
import { listClientOptions } from "@/server/dal/clients";
import { listCompanyTechnicianOptions } from "@/server/dal/company-members";
import { requireCompanyContext } from "@/server/dal/context";
import { listContracts } from "@/server/dal/contracts";
import { listCompanyServiceOrderItemsByOrderIds } from "@/server/dal/service-order-items";
import { listServiceOrderTypes } from "@/server/dal/service-order-types";
import { listServiceOrders } from "@/server/dal/service-orders";
import { can } from "@/server/policies";

type ServiceOrdersPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ServiceOrdersPage({ searchParams }: ServiceOrdersPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:read")) {
    redirect("/field");
  }

  const query = parseServiceOrderListQuery(await searchParams);

  const [
    ordersResult,
    types,
    clients,
    technicians,
    contractsResult,
    assetsResult,
    allItems,
  ] = await Promise.all([
    listServiceOrders(query),
    listServiceOrderTypes(),
    listClientOptions(),
    listCompanyTechnicianOptions(),
    listContracts({ q: "", status: "active", page: 1, pageSize: 50 }),
    listAssetUnits({ q: "", ownershipType: "all", status: "all" }),
    listCompanyServiceOrderItemsByOrderIds(),
  ]);

  const addressIds = [
    ...new Set(
      ordersResult.items
        .map((o) => o.addressId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const addresses = await listAddressesByIds(addressIds);
  const addressById = new Map(addresses.map((a) => [a.id, a] as const));

  const billableTotalByOrderId: Record<string, number> = {};
  for (const item of allItems) {
    if (
      item.approvalStatus !== "rejected" &&
      (item.billingMode === "billable_now" || item.billingMode === "billable_next_cycle")
    ) {
      billableTotalByOrderId[item.serviceOrderId] =
        (billableTotalByOrderId[item.serviceOrderId] ?? 0) + Number(item.totalPrice);
    }
  }

  const clientById = new Map(clients.map((c) => [c.id, c] as const));
  const techById = new Map(technicians.map((t) => [t.userId, t] as const));
  const typeById = new Map(types.map((t) => [t.id, t] as const));

  const orderRows = ordersResult.items.map((o) => {
    const addr = o.addressId ? addressById.get(o.addressId) : undefined;
    const client = clientById.get(o.clientId);
    const tech = o.assignedTechnicianId ? techById.get(o.assignedTechnicianId) : undefined;
    const osType = o.typeId ? typeById.get(o.typeId) : undefined;

    return {
      id: o.id,
      code: o.code,
      title: o.title,
      status: o.status,
      priority: o.priority,
      clientId: o.clientId,
      clientName: client?.name ?? "Cliente",
      typeId: o.typeId,
      typeName: osType?.name ?? null,
      typeColor: osType?.color ?? "primary",
      contractId: o.contractId,
      assignedTechnicianId: o.assignedTechnicianId,
      technicianName: tech?.name ?? null,
      slaResolutionDueAt: o.slaResolutionDueAt ? o.slaResolutionDueAt.toISOString() : null,
      scheduledStartAt: o.scheduledStartAt ? o.scheduledStartAt.toISOString() : null,
      estimatedDurationMinutes: o.estimatedDurationMinutes,
      reworkOfServiceOrderId: o.reworkOfServiceOrderId,
      publicToken: o.publicToken,
      billableTotal: billableTotalByOrderId[o.id] ?? 0,
      cityLabel: addr ? `${addr.neighborhood}, ${addr.city}/${addr.state}` : null,
      latitude: addr?.latitude ?? null,
      longitude: addr?.longitude ?? null,
      createdAt: o.createdAt.toISOString(),
    };
  });

  return (
    <ServiceOrdersWorkspace
      orders={orderRows}
      total={ordersResult.total}
      query={query}
      types={types.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.category,
        defaultSlaResponseHours: t.defaultSlaResponseHours,
        defaultSlaResolutionHours: t.defaultSlaResolutionHours,
        defaultDurationMinutes: t.defaultDurationMinutes,
        requiresQuoteApproval: t.requiresQuoteApproval,
        hasChecklist: Boolean(t.defaultChecklistTemplateId),
      }))}
      clients={clients.map((c) => ({ id: c.id, name: c.name }))}
      technicians={technicians.map((t) => ({ userId: t.userId, name: t.name }))}
      contracts={contractsResult.items.map((c) => ({
        id: c.id,
        clientId: c.clientId,
        name: c.name,
      }))}
      assets={assetsResult.items.map((a) => ({
        id: a.id,
        clientId: a.clientId,
        name: a.name,
        serialNumber: a.serialNumber,
      }))}
    />
  );
}
