import { redirect } from "next/navigation";

import { ServicesWorkspace } from "@/components/services/services-workspace";
import { parseServiceCatalogListQuery } from "@/schemas/service-catalog";
import { requireCompanyContext } from "@/server/dal/context";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listServiceCatalog } from "@/server/dal/service-catalog";
import { can } from "@/server/policies";

type ServicesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ServicesPage({ searchParams }: ServicesPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-catalog:manage")) {
    redirect("/field");
  }

  const query = parseServiceCatalogListQuery(await searchParams);

  const [result, serviceProfiles, incomeCategories] = await Promise.all([
    listServiceCatalog(query),
    listCompanyIssuerServiceProfileOptions(),
    listFinancialCategoryOptions("income"),
  ]);

  return (
    <ServicesWorkspace
      services={result.items}
      total={result.total}
      query={query}
      serviceProfiles={serviceProfiles.map((p) => ({ id: p.id, name: p.name }))}
      incomeCategories={incomeCategories}
    />
  );
}
