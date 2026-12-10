import Link from "next/link";
import { Plus } from "lucide-react";

import { AccountsReceivableFilters } from "@/components/accounts-receivable/accounts-receivable-filters";
import { AccountsReceivableListPanel } from "@/components/accounts-receivable/accounts-receivable-list-panel";
import { AccountsReceivablePagination } from "@/components/accounts-receivable/accounts-receivable-pagination";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompetenceMonth } from "@/lib/billing";
import { formatCurrency } from "@/lib/format-currency";
import { parseAccountReceivableListQuery } from "@/schemas/accounts-receivable";
import { listAccountsReceivable } from "@/server/dal/accounts-receivable";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientsByIds } from "@/server/dal/clients";
import {
  listContractIdsByNameSearch,
  listContractSummariesByIds,
} from "@/server/dal/contracts";
import { listIssuerOptions } from "@/server/dal/issuers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type AccountsReceivablePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AccountsReceivablePage({
  searchParams,
}: AccountsReceivablePageProps) {
  await requireCompanyPagePermission("accounts-receivable:read");
  const params = await searchParams;
  const parsedQuery = parseAccountReceivableListQuery(params);
  const query = {
    ...parsedQuery,
    competenceMonth: parsedQuery.competenceMonth ?? formatCompetenceMonth(new Date()),
  };

  const contractIds = query.q ? await listContractIdsByNameSearch(query.q) : undefined;
  const { items, total, summary } = await listAccountsReceivable(query, { contractIds });

  const [clientSummaries, contractSummaries, issuerOptions, bankAccountOptions] =
    await Promise.all([
      listClientsByIds([...new Set(items.map((item) => item.clientId))]),
      listContractSummariesByIds([
        ...new Set(items.map((item) => item.contractId).filter(Boolean) as string[]),
      ]),
      listIssuerOptions(),
      listBankAccountOptions(),
    ]);
  const hasInterAccount = bankAccountOptions.some((account) => account.hasInterCredentials);

  const clientNameById = new Map(
    clientSummaries.map((client) => [client.id, client.name] as const),
  );
  const contractNameById = new Map(
    contractSummaries.map((contract) => [contract.id, contract.name] as const),
  );
  const issuerNameById = new Map(
    issuerOptions.map((issuer) => [issuer.id, issuer.tradeName || issuer.legalName] as const),
  );

  const rows = items.map((item) => ({
    id: item.id,
    clientId: item.clientId,
    clientName: clientNameById.get(item.clientId),
    issuerId: item.issuerId,
    issuerName: item.issuerId ? issuerNameById.get(item.issuerId) ?? null : null,
    contractId: item.contractId,
    contractName: item.contractId ? contractNameById.get(item.contractId) : null,
    description: item.description,
    origin: item.origin,
    installmentNumber: item.installmentNumber,
    installmentTotal: item.installmentTotal,
    amount: item.amount,
    paidAmount: item.paidAmount,
    competenceDate: item.competenceDate,
    dueDate: item.dueDate,
    status: item.status,
    paymentDate: item.paymentDate,
    paymentMethod: item.paymentMethod,
    nfseStatus: item.nfseStatus,
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Contas a receber"
        description="Gerencie cobranças recorrentes e avulsas, parcelamentos, NFS-e e baixas parciais ou totais."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/billing">Faturamento em lote</Link>
            </Button>
            <Button asChild>
              <Link href="/accounts-receivable/new">
                <Plus className="mr-1.5 size-4" />
                Faturamento avulso
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Total faturado
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {formatCurrency(summary.totalAmount)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{total} título(s) no filtro</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Recebido
            </p>
            <p className="mt-1 text-2xl font-bold text-success tabular-nums">
              {formatCurrency(summary.paidAmount)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Liquidações totais e parciais</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Em aberto
            </p>
            <p className="mt-1 text-2xl font-bold text-primary tabular-nums">
              {formatCurrency(summary.pendingAmount)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Saldo pendente a receber</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Vencido
            </p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                summary.overdueCount > 0 ? "text-destructive" : "text-muted-foreground"
              }`}
            >
              {formatCurrency(summary.overdueAmount)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {summary.overdueCount} título(s) em atraso
            </p>
          </CardContent>
        </Card>
      </div>

      <AccountsReceivableFilters
        key={`${query.q}-${query.status}-${query.origin}-${query.competenceMonth}-${query.issuerId}`}
        query={query}
        issuers={issuerOptions.map((issuer) => ({
          id: issuer.id,
          label: issuer.tradeName || issuer.legalName,
        }))}
      />
      <AccountsReceivableListPanel
        rows={rows}
        showIssuer={issuerOptions.length > 1}
        hasInterAccount={hasInterAccount}
      />
      <AccountsReceivablePagination query={query} total={total} />
    </div>
  );
}
