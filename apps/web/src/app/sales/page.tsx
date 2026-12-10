import { SalesWorkspace } from "@/components/sales/sales-workspace";
import { parseSalesOrderListQuery } from "@/schemas/sales-orders";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientOptions } from "@/server/dal/clients";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listEnabledIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { listIssuerOptions } from "@/server/dal/issuers";
import { listProductInvoiceSummariesByIds } from "@/server/dal/product-invoices";
import { listProductOptions } from "@/server/dal/products";
import { listSalesOrders } from "@/server/dal/sales-orders";
import { listStockLocations } from "@/server/dal/stock-locations";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type SalesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SalesPage({ searchParams }: SalesPageProps) {
  await requireCompanyPagePermission("sales-orders:read");

  const rawSearchParams = await searchParams;
  const query = parseSalesOrderListQuery(rawSearchParams);
  const initialEditOrderId =
    typeof rawSearchParams.edit === "string" ? rawSearchParams.edit.trim() : null;

  const [
    result,
    clients,
    products,
    locations,
    issuers,
    bankAccounts,
    incomeCategories,
    enabledNfeSettings,
  ] = await Promise.all([
    listSalesOrders(query),
    listClientOptions(),
    listProductOptions(),
    listStockLocations(),
    listIssuerOptions(),
    listBankAccountOptions(),
    listFinancialCategoryOptions("income"),
    listEnabledIssuerNfeSettings(),
  ]);

  const activeInvoiceIds = Array.from(
    new Set(
      result.items
        .map((order) => order.activeProductInvoiceId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const invoiceSummaries = await listProductInvoiceSummariesByIds(activeInvoiceIds);
  const invoiceSummaryById = Object.fromEntries(
    invoiceSummaries.map((inv) => [inv.id, inv] as const),
  );

  return (
    <SalesWorkspace
      orders={result.items}
      total={result.total}
      query={query}
      initialEditOrderId={initialEditOrderId}
      invoiceSummaryById={invoiceSummaryById}
      clients={clients.map((c) => ({ id: c.id, name: c.name }))}
      products={products}
      locations={locations.map((l) => ({ id: l.id, name: l.name, isDefault: l.isDefault }))}
      issuers={issuers.map((i) => ({ id: i.id, name: i.tradeName || i.legalName }))}
      enabledNfeIssuerIds={enabledNfeSettings.map((s) => s.issuerId)}
      bankAccounts={bankAccounts.map((b) => ({ id: b.id, name: b.name }))}
      incomeCategories={incomeCategories}
    />
  );
}
