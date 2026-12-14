import Link from "next/link";
import { notFound } from "next/navigation";

import { ClientAssetsSection } from "@/components/assets/client-assets-section";
import { ContractDocumentsSection } from "@/components/contracts/contract-documents-section";
import { ContractForm } from "@/components/contracts/contract-form";
import { ContractReadjustmentsSection } from "@/components/contracts/contract-readjustments-section";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { buildContractFormInitial } from "@/lib/contract-form-initial";
import { sanitizeReturnTo } from "@/lib/return-to";
import { listAssetUnitsByContractId } from "@/server/dal/asset-units";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientOptions } from "@/server/dal/clients";
import { listContractReadjustments } from "@/server/dal/contract-readjustments";
import { listSignersByDocumentIdsInternal } from "@/server/dal/contract-document-signers";
import { listContractDocumentsByContractIdsInternal } from "@/server/dal/contract-documents";
import { getContractById } from "@/server/dal/contracts";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listIssuerOptions } from "@/server/dal/issuers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type EditContractPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function EditContractPage({
  params,
  searchParams,
}: EditContractPageProps) {
  const ctx = await requireCompanyPagePermission("contracts:read");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const uploadError =
    typeof query.uploadError === "string" ? query.uploadError : undefined;
  const defaultHistoryOpen = query.history === "1";
  const returnTo = sanitizeReturnTo(query.returnTo);
  const backHref = returnTo ?? "/contracts";

  const [
    contract,
    clients,
    issuers,
    serviceProfiles,
    bankAccounts,
    incomeCategories,
    costCenters,
    readjustments,
    contractAssets,
    contractDocs,
  ] = await Promise.all([
    getContractById(id),
    listClientOptions(),
    listIssuerOptions(),
    listCompanyIssuerServiceProfileOptions(),
    listBankAccountOptions(),
    listFinancialCategoryOptions("income"),
    listCostCenterOptions(),
    listContractReadjustments(id),
    listAssetUnitsByContractId(id),
    listContractDocumentsByContractIdsInternal(ctx.companyId, [id]),
  ]);

  if (!contract) {
    notFound();
  }

  const docSigners = await listSignersByDocumentIdsInternal(
    ctx.companyId,
    contractDocs.map((d) => d.id),
  );
  const signerStatsByDoc = new Map<string, { signed: number; total: number }>();
  for (const s of docSigners) {
    const entry = signerStatsByDoc.get(s.documentId) ?? { signed: 0, total: 0 };
    entry.total += 1;
    if (s.status === "signed") entry.signed += 1;
    signerStatsByDoc.set(s.documentId, entry);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={contract.name}
        description="Editar dados contratuais, ciclo de cobrança, reajustes, configuração fiscal e PDF assinado."
        actions={
          <Button variant="outline" asChild>
            <Link href={backHref}>Voltar</Link>
          </Button>
        }
      />

      <ContractDocumentsSection
        contractId={contract.id}
        clientId={contract.clientId}
        contractName={contract.name}
        documents={contractDocs.map((d) => {
          const stats = signerStatsByDoc.get(d.id) ?? { signed: 0, total: 0 };
          return {
            id: d.id,
            code: d.code,
            title: d.title,
            kind: d.kind,
            status: d.status,
            signedCount: stats.signed,
            totalSigners: stats.total,
            verificationCode: d.verificationCode,
            createdAt: d.createdAt,
          };
        })}
      />

      <ContractReadjustmentsSection
        contractId={contract.id}
        originalAmount={contract.originalAmount}
        currentAmount={contract.amount}
        startDate={contract.startDate}
        defaultIndex={contract.readjustmentIndex}
        readjustmentMonth={contract.readjustmentMonth}
        lastReadjustedAt={contract.lastReadjustedAt}
        readjustments={readjustments}
        defaultHistoryOpen={defaultHistoryOpen}
      />

      <ClientAssetsSection
        title="Equipamentos vinculados ao contrato"
        description="Itens em comodato, locação ou cobertos por este contrato."
        clientId={contract.clientId}
        assets={contractAssets}
      />

      <ContractForm
        key={`${contract.id}-${contract.updatedAt.toISOString()}`}
        mode="edit"
        contractId={contract.id}
        hasReadjustments={readjustments.length > 0}
        backHref={backHref}
        returnTo={returnTo}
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
    </div>
  );
}
