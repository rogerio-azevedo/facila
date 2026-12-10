import { SuppliersWorkspace } from "@/components/suppliers/suppliers-workspace";
import { parseSupplierListQuery } from "@/schemas/suppliers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listSuppliers } from "@/server/dal/suppliers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type SuppliersPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SuppliersPage({ searchParams }: SuppliersPageProps) {
  await requireCompanyPagePermission("suppliers:read");
  const query = parseSupplierListQuery(await searchParams);

  const [result, expenseCategories] = await Promise.all([
    listSuppliers(query),
    listFinancialCategoryOptions("expense"),
  ]);

  return (
    <SuppliersWorkspace
      suppliers={result.items}
      total={result.total}
      query={query}
      expenseCategories={expenseCategories}
    />
  );
}
