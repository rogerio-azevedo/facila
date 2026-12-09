import { redirect } from "next/navigation";

import { SalesWorkspace } from "@/components/sales/sales-workspace";
import { parseSalesOrderListQuery } from "@/schemas/sales-orders";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientOptions } from "@/server/dal/clients";
import { requireCompanyContext } from "@/server/dal/context";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listEnabledIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { listIssuerOptions } from "@/server/dal/issuers";
import { listProductOptions } from "@/server/dal/products";
import { listSalesOrders } from "@/server/dal/sales-orders";
import { listStockLocations } from "@/server/dal/stock-locations";
import { can } from "@/server/policies";

type SalesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SalesPage({ searchParams }: SalesPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "sales-orders:read")) {
    redirect(ctx.role === "sales" ? "/crm" : "/field");
  }

  const query = parseSalesOrderListQuery(await searchParams);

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

  return (
    <SalesWorkspace
      orders={result.items}
      total={result.total}
      query={query}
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
