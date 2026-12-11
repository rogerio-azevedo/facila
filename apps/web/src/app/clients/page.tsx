import { MapIcon } from "lucide-react";
import Link from "next/link";

import { ClientsFilters } from "@/components/clients/clients-filters";
import { ClientsPagination } from "@/components/clients/clients-pagination";
import { ClientsTable } from "@/components/clients/clients-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { buildClientsListHref } from "@/lib/clients-list-url";
import { appendReturnTo } from "@/lib/return-to";
import { parseClientListQuery } from "@/schemas/clients";
import { listPrimaryAddressesByClientIds } from "@/server/dal/addresses";
import { listClients } from "@/server/dal/clients";
import { listActiveContractStatsByClientIds } from "@/server/dal/contracts";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ClientsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ClientsPage({ searchParams }: ClientsPageProps) {
  const [ctx, params] = await Promise.all([
    requireCompanyPagePermission("clients:read"),
    searchParams,
  ]);
  const query = parseClientListQuery(params);
  const { items, total } = await listClients(query);
  const clientIds = items.map((item) => item.id);
  const canReadContracts = can(ctx, "contracts:read");
  const canManageClients = can(ctx, "clients:manage");
  const [addresses, contractStats] = await Promise.all([
    listPrimaryAddressesByClientIds(clientIds),
    canReadContracts ? listActiveContractStatsByClientIds(clientIds) : Promise.resolve([]),
  ]);

  const addressByClientId = new Map(
    addresses.map((address) => [address.clientId, address] as const),
  );
  const statsByClientId = new Map(
    contractStats.map((stat) => [stat.clientId, stat] as const),
  );

  const currentListHref = buildClientsListHref(query);
  const newClientHref =
    currentListHref !== "/clients"
      ? appendReturnTo("/clients/new", currentListHref)
      : "/clients/new";
  const rows = items.map((item) => {
    const address = addressByClientId.get(item.id);
    const stats = statsByClientId.get(item.id);

    return {
      ...item,
      city: address?.city ?? null,
      state: address?.state ?? null,
      activeContracts: stats?.activeCount ?? 0,
      monthlyAmount: stats?.monthlyAmount ?? "0",
      contracts: stats?.contracts ?? [],
    };
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Clientes"
        description="Gerencie os dados contratuais dos seus clientes para faturamento."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link href="/maps" className="gap-1.5">
                <MapIcon className="size-4" aria-hidden="true" />
                Ver no mapa
              </Link>
            </Button>
            {canManageClients ? (
              <Button asChild>
                <Link href={newClientHref}>Novo cliente</Link>
              </Button>
            ) : (
              <Button variant="outline" asChild>
                <Link href="/crm">Ir para o CRM</Link>
              </Button>
            )}
          </div>
        }
      />

      <ClientsFilters
        key={`${query.q}-${query.personType}-${query.onlyWithActiveContract}`}
        query={query}
      />
      <ClientsTable rows={rows} currentListHref={currentListHref} />
      <ClientsPagination query={query} total={total} />
    </div>
  );
}
