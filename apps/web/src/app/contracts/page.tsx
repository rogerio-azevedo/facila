import Link from "next/link";

import { ContractsFilters } from "@/components/contracts/contracts-filters";
import { ContractsPagination } from "@/components/contracts/contracts-pagination";
import { ContractsTable } from "@/components/contracts/contracts-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { buildContractsListHref } from "@/lib/contracts-list-url";
import { appendReturnTo } from "@/lib/return-to";
import { parseContractListQuery } from "@/schemas/contracts";
import { listClientsByIds } from "@/server/dal/clients";
import { countContractReadjustmentsByContractIds } from "@/server/dal/contract-readjustments";
import { listContracts } from "@/server/dal/contracts";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ContractsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ContractsPage({ searchParams }: ContractsPageProps) {
  await requireCompanyPagePermission("contracts:read");
  const params = await searchParams;
  const query = parseContractListQuery(params);
  const { items, total } = await listContracts(query);
  const [clientSummaries, readjustmentCountById] = await Promise.all([
    listClientsByIds([...new Set(items.map((item) => item.clientId))]),
    countContractReadjustmentsByContractIds(items.map((item) => item.id)),
  ]);
  const clientNameById = new Map(clientSummaries.map((client) => [client.id, client.name] as const));

  const rows = items.map((item) => ({
    ...item,
    clientName: clientNameById.get(item.clientId),
    readjustmentCount: readjustmentCountById.get(item.id) ?? 0,
  }));

  const currentListHref = buildContractsListHref(query);
  const returnTo = currentListHref !== "/contracts" ? currentListHref : undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Contratos"
        description="Gerencie os dados contratuais dos seus clientes para faturamento."
        actions={
          <Button asChild>
            <Link href={appendReturnTo("/contracts/new", returnTo)}>Novo contrato</Link>
          </Button>
        }
      />

      <ContractsFilters
        key={`${query.q}-${query.status}-${query.hasPenalty}`}
        query={query}
      />
      <ContractsTable rows={rows} showClient returnTo={returnTo} />
      <ContractsPagination query={query} total={total} />
    </div>
  );
}
