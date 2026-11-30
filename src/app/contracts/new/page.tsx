import Link from "next/link";

import { ContractForm } from "@/components/contracts/contract-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientOptions } from "@/server/dal/clients";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listIssuerOptions } from "@/server/dal/issuers";

type NewContractPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewContractPage({ searchParams }: NewContractPageProps) {
  const params = await searchParams;
  const clientId = typeof params.clientId === "string" ? params.clientId : undefined;
  const [clients, issuers, serviceProfiles, bankAccounts, incomeCategories, costCenters] =
    await Promise.all([
      listClientOptions(),
      listIssuerOptions(),
      listCompanyIssuerServiceProfileOptions(),
      listBankAccountOptions(),
      listFinancialCategoryOptions("income"),
      listCostCenterOptions(),
    ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo contrato"
        description="Cadastre um contrato recorrente ou único vinculado a um cliente, com ciclo de cobrança, conta bancária e configuração fiscal."
        actions={
          <Button variant="outline" asChild>
            <Link href="/contracts">Voltar</Link>
          </Button>
        }
      />

      <ContractForm
        mode="create"
        clients={clients}
        issuers={issuers}
        serviceProfiles={serviceProfiles}
        bankAccounts={bankAccounts}
        incomeCategories={incomeCategories}
        costCenters={costCenters}
        initial={{
          clientId: clientId ?? "",
        }}
      />
    </div>
  );
}
