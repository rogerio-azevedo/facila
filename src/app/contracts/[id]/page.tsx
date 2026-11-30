import Link from "next/link";
import { notFound } from "next/navigation";

import { ContractForm } from "@/components/contracts/contract-form";
import { ContractReadjustmentsSection } from "@/components/contracts/contract-readjustments-section";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { buildContractFormInitial } from "@/lib/contract-form-initial";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientOptions } from "@/server/dal/clients";
import { listContractReadjustments } from "@/server/dal/contract-readjustments";
import { getContractById } from "@/server/dal/contracts";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listIssuerOptions } from "@/server/dal/issuers";

type EditContractPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function EditContractPage({
  params,
  searchParams,
}: EditContractPageProps) {
  const { id } = await params;
  const query = await searchParams;
  const uploadError =
    typeof query.uploadError === "string" ? query.uploadError : undefined;

  const [
    contract,
    clients,
    issuers,
    serviceProfiles,
    bankAccounts,
    incomeCategories,
    costCenters,
    readjustments,
  ] = await Promise.all([
    getContractById(id),
    listClientOptions(),
    listIssuerOptions(),
    listCompanyIssuerServiceProfileOptions(),
    listBankAccountOptions(),
    listFinancialCategoryOptions("income"),
    listCostCenterOptions(),
    listContractReadjustments(id),
  ]);

  if (!contract) {
    notFound();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={contract.name}
        description="Editar dados contratuais, ciclo de cobrança, reajustes, configuração fiscal e PDF assinado."
        actions={
          <Button variant="outline" asChild>
            <Link href="/contracts">Voltar</Link>
          </Button>
        }
      />

      <ContractForm
        key={`${contract.id}-${contract.updatedAt.toISOString()}`}
        mode="edit"
        contractId={contract.id}
        clients={clients}
        issuers={issuers}
        serviceProfiles={serviceProfiles}
        bankAccounts={bankAccounts}
        incomeCategories={incomeCategories}
        costCenters={costCenters}
        initial={buildContractFormInitial(contract)}
        fileMeta={{
          fileName: contract.fileName,
          fileUploadedAt: contract.fileUploadedAt,
        }}
        initialUploadError={uploadError}
      />

      <ContractReadjustmentsSection
        contractId={contract.id}
        currentAmount={contract.amount}
        defaultIndex={contract.readjustmentIndex}
        lastReadjustedAt={contract.lastReadjustedAt}
        readjustments={readjustments}
      />
    </div>
  );
}
