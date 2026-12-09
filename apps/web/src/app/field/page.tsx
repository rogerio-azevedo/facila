import { BoxesIcon, ExternalLinkIcon, MapPinIcon, NavigationIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  serviceOrderPriorityClasses,
  serviceOrderPriorityLabels,
  serviceOrderStatusBadgeClasses,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";
import { listAddressesByIds } from "@/server/dal/addresses";
import { listClientNamesByIdsInternal } from "@/server/dal/clients";
import { listServiceOrders } from "@/server/dal/service-orders";
import { listStockBalances } from "@/server/dal/stock-balances";
import { listStockLocations } from "@/server/dal/stock-locations";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function FieldHomePage() {
  const ctx = await requireCompanyPagePermission("service-orders:field");
  const [locations, ordersResult] = await Promise.all([
    listStockLocations(),
    listServiceOrders({
      q: "",
      status: "all",
      priority: "all",
      technicianId: ctx.userId,
      view: "list",
    }),
  ]);

  const myLocations =
    ctx.role === "technician"
      ? locations
      : locations.filter((l) => l.technicianUserId === ctx.userId);
  const myLocationIds = myLocations.map((l) => l.id);
  const addressIds = [
    ...new Set(
      ordersResult.items
        .map((o) => o.addressId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const clientIds = [...new Set(ordersResult.items.map((o) => o.clientId))];

  const [balances, addresses, clients] = await Promise.all([
    myLocationIds.length > 0 ? listStockBalances({ locationIds: myLocationIds }) : Promise.resolve([]),
    listAddressesByIds(addressIds),
    listClientNamesByIdsInternal(clientIds, ctx.companyId),
  ]);

  const addressById = new Map(addresses.map((a) => [a.id, a] as const));
  const clientById = new Map(clients.map((c) => [c.id, c.name] as const));
  const totalItemsInVan = balances.reduce((acc, b) => acc + Number(b.quantity), 0);

  const activeOrders = ordersResult.items.filter(
    (o) => !["invoiced", "canceled"].includes(o.status),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meu Dia — Operação em Campo"
        description="Suas Ordens de Serviço atribuídas e o estoque da sua viatura em uma tela rápida."
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <WrenchIcon className="h-4 w-4 text-primary" />
              OS ativas atribuídas a você
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{activeOrders.length}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <BoxesIcon className="h-4 w-4 text-navy" />
              Peças na minha viatura
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-end justify-between">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {totalItemsInVan.toLocaleString("pt-BR")}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {myLocations.length > 0
                  ? myLocations.map((l) => l.name).join(", ")
                  : "Nenhuma viatura vinculada"}
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/inventory">Ver saldo</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-navy">
          Agenda de Atendimentos
        </h2>

        {activeOrders.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Nenhuma OS atribuída no momento</CardTitle>
              <CardDescription>
                Assim que o despacho atribuir uma Ordem de Serviço para você, ela aparecerá aqui com rota 1-clique, checklist e assinatura.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {activeOrders.map((order) => {
              const addr = order.addressId ? addressById.get(order.addressId) : undefined;
              const clientName = clientById.get(order.clientId);
              return (
                <Card key={order.id} className="border-border hover:border-primary/50">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-navy">
                        {order.code}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-2 py-0.5 text-[11px] font-semibold ${serviceOrderPriorityClasses[order.priority]}`}
                        >
                          {serviceOrderPriorityLabels[order.priority]}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${serviceOrderStatusBadgeClasses[order.status]}`}
                        >
                          {serviceOrderStatusLabels[order.status]}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="font-semibold text-foreground">{order.title}</p>
                      {clientName ? (
                        <p className="text-xs font-medium text-muted-foreground">
                          {clientName}
                        </p>
                      ) : null}
                      {order.scheduledStartAt ? (
                        <p className="mt-0.5 text-xs text-primary font-medium">
                          Agendada:{" "}
                          {new Intl.DateTimeFormat("pt-BR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(order.scheduledStartAt))}
                        </p>
                      ) : null}
                      {addr ? (
                        <p className="mt-1 flex items-start gap-1 text-xs text-muted-foreground">
                          <MapPinIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            {addr.street}, {addr.number} — {addr.neighborhood}, {addr.city}
                          </span>
                        </p>
                      ) : null}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <Button asChild className="flex-1 gap-1.5">
                        <Link href={`/service-orders/${order.id}`}>
                          <ExternalLinkIcon className="h-4 w-4" />
                          Abrir atendimento
                        </Link>
                      </Button>
                      {addr?.latitude && addr?.longitude ? (
                        <Button variant="outline" asChild className="gap-1.5">
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${addr.latitude},${addr.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <NavigationIcon className="h-4 w-4" />
                            Rota
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
