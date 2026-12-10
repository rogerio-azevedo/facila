import Link from "next/link";

import { AccountReceivableForm } from "@/components/accounts-receivable/account-receivable-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { sanitizeReturnTo } from "@/lib/return-to";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientBillingOptions } from "@/server/dal/clients";
import { listContractOptions } from "@/server/dal/contracts";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listIssuerOptions } from "@/server/dal/issuers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type NewAccountReceivablePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewAccountReceivablePage({
  searchParams,
}: NewAccountReceivablePageProps) {
  await requireCompanyPagePermission("accounts-receivable:manage");
  const params = await searchParams;
  const clientId = typeof params.clientId === "string" ? params.clientId : undefined;
  const returnTo = sanitizeReturnTo(params.returnTo);
  const backHref = returnTo ?? "/accounts-receivable";

  const [
    clients,
    contracts,
    issuers,
    serviceProfiles,
    bankAccounts,
    incomeCategories,
    costCenters,
  ] = await Promise.all([
    listClientBillingOptions(),
    listContractOptions(),
    listIssuerOptions(),
    listCompanyIssuerServiceProfileOptions(),
    listBankAccountOptions(),
    listFinancialCategoryOptions("income"),
    listCostCenterOptions(),
  ]);

  const preselectedClient = clientId ? clients.find((c) => c.id === clientId) : undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Faturamento avulso"
        description="Crie cobranças avulsas em parcela única ou parceladas em até 36x, com prévia tributária e opção de emitir NFS-e imediatamente."
        actions={
          <Button variant="outline" asChild>
            <Link href={backHref}>Voltar</Link>
          </Button>
        }
      />

      <AccountReceivableForm
        mode="create"
        backHref={backHref}
        returnTo={returnTo}
        clients={clients}
        contracts={contracts}
        issuers={issuers}
        serviceProfiles={serviceProfiles}
        bankAccounts={bankAccounts}
        incomeCategories={incomeCategories}
        costCenters={costCenters}
        initial={{
          clientId: clientId ?? "",
          issuerId: preselectedClient?.defaultIssuerId ?? "",
          bankAccountId: preselectedClient?.defaultBankAccountId ?? "",
          paymentMethod: preselectedClient?.defaultPaymentMethod ?? "",
        }}
      />
    </div>
  );
}
