import Link from "next/link";
import { Plus } from "lucide-react";

import { AccountsPayableFilters } from "@/components/accounts-payable/accounts-payable-filters";
import { AccountsPayablePagination } from "@/components/accounts-payable/accounts-payable-pagination";
import { AccountsPayableTable } from "@/components/accounts-payable/accounts-payable-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format-currency";
import { parseAccountPayableListQuery } from "@/schemas/accounts-payable";
import { listAccountsPayable } from "@/server/dal/accounts-payable";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import {
  listSupplierIdsByNameSearch,
  listSupplierOptions,
} from "@/server/dal/suppliers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type AccountsPayablePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AccountsPayablePage({
  searchParams,
}: AccountsPayablePageProps) {
  await requireCompanyPagePermission("accounts-payable:read");
  const params = await searchParams;
  const query = parseAccountPayableListQuery(params);

  const [suppliers, expenseCategories, supplierIds] = await Promise.all([
    listSupplierOptions(),
    listFinancialCategoryOptions("expense"),
    query.q ? listSupplierIdsByNameSearch(query.q) : Promise.resolve(undefined),
  ]);

  const { items, total, summary } = await listAccountsPayable(query, { supplierIds });

  const supplierNameById = new Map(suppliers.map((s) => [s.id, s.name] as const));
  const categoryNameById = new Map(
    expenseCategories.map((c) => [c.id, c.code ? `${c.code} · ${c.name}` : c.name] as const),
  );

  const rows = items.map((item) => ({
    id: item.id,
    description: item.description,
    supplierName: item.supplierId ? (supplierNameById.get(item.supplierId) ?? null) : null,
    categoryName: item.categoryId ? (categoryNameById.get(item.categoryId) ?? null) : null,
    installmentNumber: item.installmentNumber,
    installmentTotal: item.installmentTotal,
    amount: item.amount,
    paidAmount: item.paidAmount,
    dueDate: item.dueDate,
    status: item.status,
    paymentDate: item.paymentDate,
    paymentMethod: item.paymentMethod,
    documentNumber: item.documentNumber,
    attachmentFilename: item.attachmentFilename,
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Contas a pagar"
        description="Controle despesas, parcelas, recorrências, comprovantes no R2 e categorização para o DRE."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/suppliers">Fornecedores</Link>
            </Button>
            <Button asChild>
              <Link href="/accounts-payable/new">
                <Plus className="mr-1.5 size-4" />
                Nova conta a pagar
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Total previsto
            </p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {formatCurrency(summary.totalAmount)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {total} lançamento(s) no filtro
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Pago
            </p>
            <p className="mt-1 text-2xl font-bold text-success tabular-nums">
              {formatCurrency(summary.paidAmount)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Pagamentos totais e parciais
            </p>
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
            <p className="mt-0.5 text-xs text-muted-foreground">Saldo pendente a pagar</p>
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
              {summary.overdueCount} conta(s) em atraso
            </p>
          </CardContent>
        </Card>
      </div>

      <AccountsPayableFilters
        key={`${query.q}-${query.status}-${query.supplierId}-${query.categoryId}-${query.dueMonth}`}
        query={query}
        suppliers={suppliers}
        expenseCategories={expenseCategories}
      />

      <AccountsPayableTable rows={rows} />
      <AccountsPayablePagination query={query} total={total} />
    </div>
  );
}
