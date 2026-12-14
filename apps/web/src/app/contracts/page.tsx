import Link from "next/link";
import { CalendarClockIcon, PenLineIcon, RefreshCwIcon, TrendingUpIcon } from "lucide-react";

import { ContractsFilters } from "@/components/contracts/contracts-filters";
import { ContractsPagination } from "@/components/contracts/contracts-pagination";
import { ContractsTable } from "@/components/contracts/contracts-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { buildContractsListHref } from "@/lib/contracts-list-url";
import { formatCurrency } from "@/lib/format-currency";
import { appendReturnTo } from "@/lib/return-to";
import { parseContractListQuery } from "@/schemas/contracts";
import { getContractsGovernanceKpis } from "@/server/contracts/lifecycle-cron-service";
import { listClientsByIds } from "@/server/dal/clients";
import { countContractReadjustmentsByContractIds } from "@/server/dal/contract-readjustments";
import { listContracts } from "@/server/dal/contracts";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ContractsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ContractsPage({ searchParams }: ContractsPageProps) {
  const ctx = await requireCompanyPagePermission("contracts:read");
  const canManageSettings = can(ctx, "contract-settings:manage");
  const params = await searchParams;
  const query = parseContractListQuery(params);
  const [{ items, total }, kpis] = await Promise.all([
    listContracts(query),
    getContractsGovernanceKpis(ctx.companyId),
  ]);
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
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link href="/contracts/templates">Modelos</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/contracts/documents">Assinaturas</Link>
            </Button>
            {canManageSettings ? (
              <Button variant="outline" asChild>
                <Link href="/contracts/settings">Configurações</Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href={appendReturnTo("/contracts/new", returnTo)}>Novo contrato</Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">MRR Ativo</p>
              <p className="text-xl font-bold text-navy tabular-nums">
                {formatCurrency(kpis.activeMrrAmount)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {kpis.activeContractsCount} contrato(s) ativo(s)
              </p>
            </div>
            <TrendingUpIcon className="size-5 text-primary" />
          </CardContent>
        </Card>

        <Link href="/contracts/documents" className="block transition-opacity hover:opacity-90">
          <Card className={kpis.awaitingSignatureCount > 0 ? "border-primary/40" : ""}>
            <CardContent className="flex items-start justify-between p-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Aguardando Assinatura</p>
                <p className="text-xl font-bold text-primary tabular-nums">
                  {kpis.awaitingSignatureCount}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Envelopes pendentes de signatários
                </p>
              </div>
              <PenLineIcon className="size-5 text-primary" />
            </CardContent>
          </Card>
        </Link>

        <Card className={kpis.expiringManualCount > 0 ? "border-warning/50" : ""}>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Vencendo em 30 dias</p>
              <p className="text-xl font-bold text-foreground tabular-nums">
                {kpis.expiringIn30DaysCount}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {kpis.expiringManualCount > 0
                  ? `${kpis.expiringManualCount} exige(m) renovação manual`
                  : "Sem pendências críticas de renovação"}
              </p>
            </div>
            <CalendarClockIcon className="size-5 text-warning" />
          </CardContent>
        </Card>

        <Card className={kpis.readjustmentsDueThisMonthCount > 0 ? "border-primary/40" : ""}>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Reajustes no Mês</p>
              <p className="text-xl font-bold text-foreground tabular-nums">
                {kpis.readjustmentsDueThisMonthCount}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Contratos elegíveis para reajuste anual
              </p>
            </div>
            <RefreshCwIcon className="size-5 text-primary" />
          </CardContent>
        </Card>
      </div>

      <ContractsFilters
        key={`${query.q}-${query.status}-${query.hasPenalty}`}
        query={query}
      />
      <ContractsTable rows={rows} showClient returnTo={returnTo} />
      <ContractsPagination query={query} total={total} />
    </div>
  );
}
