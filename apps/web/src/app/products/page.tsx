import { redirect } from "next/navigation";

import { ProductsWorkspace } from "@/components/products/products-workspace";
import { parseProductListQuery } from "@/schemas/products";
import { requireCompanyContext } from "@/server/dal/context";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listProducts } from "@/server/dal/products";
import { listStockBalances } from "@/server/dal/stock-balances";
import { can } from "@/server/policies";

type ProductsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ProductsPage({ searchParams }: ProductsPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "products:manage")) {
    redirect("/field");
  }

  const query = parseProductListQuery(await searchParams);

  const [result, balances, incomeCategories] = await Promise.all([
    listProducts(query),
    listStockBalances(),
    listFinancialCategoryOptions("income"),
  ]);

  const stockByProductId: Record<string, number> = {};
  for (const row of balances) {
    stockByProductId[row.productId] =
      (stockByProductId[row.productId] ?? 0) + Number(row.quantity);
  }

  return (
    <ProductsWorkspace
      products={result.items}
      total={result.total}
      query={query}
      stockByProductId={stockByProductId}
      incomeCategories={incomeCategories}
    />
  );
}
