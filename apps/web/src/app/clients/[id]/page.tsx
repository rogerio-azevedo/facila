import Link from "next/link";
import { forbidden, notFound, redirect } from "next/navigation";

import { ClientAccountsReceivableSection } from "@/components/accounts-receivable/client-accounts-receivable-section";
import { ClientAssetsSection } from "@/components/assets/client-assets-section";
import { ClientContractsSection } from "@/components/contracts/client-contracts-section";
import { ClientForm } from "@/components/clients/client-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { appendReturnTo, resolveReturnTo } from "@/lib/return-to";
import { getPrimaryAddressForClient } from "@/server/dal/addresses";
import { listAccountsReceivableByClientId } from "@/server/dal/accounts-receivable";
import { listAssetUnitsByClientId } from "@/server/dal/asset-units";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { getClientById } from "@/server/dal/clients";
import { countContractReadjustmentsByContractIds } from "@/server/dal/contract-readjustments";
import { listContractsByClientId, listContractSummariesByIds } from "@/server/dal/contracts";
import { findCrmAccountByClientIdInternal } from "@/server/dal/crm-accounts";
import { listIssuerOptions } from "@/server/dal/issuers";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type EditClientPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function EditClientPage({ params, searchParams }: EditClientPageProps) {
  const [ctx, { id }, query] = await Promise.all([
    requireCompanyPagePermission("clients:read"),
    params,
    searchParams,
  ]);
  const linkedCrmAccount = await findCrmAccountByClientIdInternal(ctx.companyId, id);
  if (!can(ctx, "clients:manage")) {
    if (ctx.role === "sales" && linkedCrmAccount) {
      redirect(`/crm/accounts/${linkedCrmAccount.id}`);
    }
    forbidden();
  }
  const backHref = resolveReturnTo(query.returnTo, "/clients");
  const [client, address, contracts, receivables, assets, issuers, bankAccounts] =
    await Promise.all([
      getClientById(id),
      getPrimaryAddressForClient(id),
      listContractsByClientId(id),
      listAccountsReceivableByClientId(id),
      listAssetUnitsByClientId(id),
      listIssuerOptions(),
      listBankAccountOptions(),
    ]);

  if (!client) {
    notFound();
  }

  const [contractSummaries, readjustmentCountById] = await Promise.all([
    listContractSummariesByIds([
      ...new Set(receivables.map((item) => item.contractId).filter(Boolean) as string[]),
    ]),
    countContractReadjustmentsByContractIds(contracts.map((item) => item.id)),
  ]);
  const contractRows = contracts.map((contract) => ({
    ...contract,
    readjustmentCount: readjustmentCountById.get(contract.id) ?? 0,
  }));
  const contractNameById = new Map(
    contractSummaries.map((contract) => [contract.id, contract.name] as const),
  );
  const receivableRows = receivables.map((item) => ({
    id: item.id,
    clientId: item.clientId,
    contractId: item.contractId,
    contractName: item.contractId ? contractNameById.get(item.contractId) : null,
    amount: item.amount,
    competenceDate: item.competenceDate,
    dueDate: item.dueDate,
    status: item.status,
    paymentDate: item.paymentDate,
    paymentMethod: item.paymentMethod,
    nfseStatus: item.nfseStatus,
  }));

  const currentClientHref =
    backHref !== "/clients" ? appendReturnTo(`/clients/${client.id}`, backHref) : `/clients/${client.id}`;

  return (
    <div className="space-y-4">
      <PageHeader
        title={client.name}
        description="Editar dados fiscais, endereço, contratos e contas a receber."
        actions={
          <div className="flex items-center gap-2">
            {linkedCrmAccount ? (
              <Button variant="outline" asChild>
                <Link href={`/crm/accounts/${linkedCrmAccount.id}`}>Ficha CRM</Link>
              </Button>
            ) : null}
            <Button variant="outline" asChild>
              <Link href={backHref}>Voltar</Link>
            </Button>
          </div>
        }
      />
      <ClientContractsSection
        clientId={client.id}
        contracts={contractRows}
        returnTo={currentClientHref}
      />
      <ClientAssetsSection clientId={client.id} assets={assets} />
      <ClientAccountsReceivableSection
        clientId={client.id}
        receivables={receivableRows}
        returnTo={currentClientHref}
      />
      <ClientForm
        mode="edit"
        clientId={client.id}
        issuerOptions={issuers.map((i) => ({
          id: i.id,
          label: i.tradeName ? `${i.tradeName} (${i.legalName})` : i.legalName,
        }))}
        bankAccountOptions={bankAccounts.map((b) => ({
          id: b.id,
          label: b.bankCode ? `${b.name} (${b.bankCode})` : b.name,
        }))}
        initialClient={{
          name: client.name,
          personType: client.personType,
          document: client.document,
          legalName: client.legalName ?? "",
          tradeName: client.tradeName ?? "",
          stateRegistration: client.stateRegistration ?? "",
          icmsTaxpayerIndicator: client.icmsTaxpayerIndicator,
          municipalRegistration: client.municipalRegistration ?? "",
          taxRegime: client.taxRegime ?? "",
          governmentEntityType:
            (client.governmentEntityType as "1" | "2" | "3" | "4" | "") ?? "",
          email: client.email ?? "",
          financialEmail: client.financialEmail ?? "",
          billingEmails: client.billingEmails.join(", "),
          batchBillingEnabled: client.batchBillingEnabled,
          defaultPaymentMethod:
            (client.defaultPaymentMethod as
              | "pix"
              | "boleto"
              | "transfer"
              | "cash"
              | "credit_card"
              | "debit_card"
              | "other"
              | "") ?? "",
          defaultIssuerId: client.defaultIssuerId ?? "",
          defaultBankAccountId: client.defaultBankAccountId ?? "",
          phone: client.phone ?? "",
        }}
        initialAddress={
          address
            ? {
                street: address.street,
                number: address.number,
                complement: address.complement ?? "",
                neighborhood: address.neighborhood,
                city: address.city,
                state: address.state,
                postalCode: address.postalCode,
                codMunicipioIbge: address.codMunicipioIbge ?? "",
                latitude: address.latitude ?? undefined,
                longitude: address.longitude ?? undefined,
              }
            : undefined
        }
      />
    </div>
  );
}
