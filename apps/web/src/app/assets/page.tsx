import { redirect } from "next/navigation";

import { AssetsWorkspace } from "@/components/assets/assets-workspace";
import { parseAssetUnitListQuery } from "@/schemas/asset-units";
import { listAssetUnits } from "@/server/dal/asset-units";
import { listClientOptions } from "@/server/dal/clients";
import { requireCompanyContext } from "@/server/dal/context";
import { listContracts } from "@/server/dal/contracts";
import { listProductOptions } from "@/server/dal/products";
import { listStockLocations } from "@/server/dal/stock-locations";
import { can } from "@/server/policies";

type AssetsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function AssetsPage({ searchParams }: AssetsPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:manage")) {
    redirect("/field");
  }

  const query = parseAssetUnitListQuery(await searchParams);

  const [result, products, clients, contractsResult, locations] = await Promise.all([
    listAssetUnits(query),
    listProductOptions(),
    listClientOptions(),
    listContracts({ q: "", status: "active", page: 1, pageSize: 50 }),
    listStockLocations(),
  ]);

  return (
    <AssetsWorkspace
      assets={result.items}
      total={result.total}
      query={query}
      products={products}
      clients={clients.map((c) => ({ id: c.id, name: c.name }))}
      contracts={contractsResult.items.map((c) => ({
        id: c.id,
        clientId: c.clientId,
        name: c.name,
      }))}
      locations={locations.map((l) => ({ id: l.id, name: l.name }))}
    />
  );
}
