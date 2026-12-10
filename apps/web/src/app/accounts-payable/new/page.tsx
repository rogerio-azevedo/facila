import Link from "next/link";

import { AccountPayableForm } from "@/components/accounts-payable/account-payable-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listSupplierOptions } from "@/server/dal/suppliers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type NewAccountPayablePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewAccountPayablePage({
  searchParams,
}: NewAccountPayablePageProps) {
  await requireCompanyPagePermission("accounts-payable:manage");
  const params = await searchParams;
  const supplierId = typeof params.supplierId === "string" ? params.supplierId : undefined;

  const [suppliers, bankAccounts, expenseCategories, costCenters] = await Promise.all([
    listSupplierOptions(),
    listBankAccountOptions(),
    listFinancialCategoryOptions("expense"),
    listCostCenterOptions(),
  ]);

  const preselectedSupplier = supplierId
    ? suppliers.find((s) => s.id === supplierId)
    : undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nova conta a pagar"
        description="Lance uma despesa única, parcelada ou recorrente mensalmente com categoria DRE, centro de custo e comprovante."
        actions={
          <Button variant="outline" asChild>
            <Link href="/accounts-payable">Voltar</Link>
          </Button>
        }
      />

      <AccountPayableForm
        mode="create"
        suppliers={suppliers}
        bankAccounts={bankAccounts}
        expenseCategories={expenseCategories}
        costCenters={costCenters}
        initial={{
          supplierId: supplierId ?? "",
          categoryId: preselectedSupplier?.defaultCategoryId ?? "",
        }}
      />
    </div>
  );
}
