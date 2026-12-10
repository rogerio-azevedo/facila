import Link from "next/link";
import { notFound } from "next/navigation";

import { AccountReceivableActions } from "@/components/accounts-receivable/account-receivable-actions";
import { AccountReceivableBoletoSection } from "@/components/accounts-receivable/account-receivable-boleto-section";
import { AccountReceivableCommunicationsSection } from "@/components/accounts-receivable/account-receivable-communications-section";
import { AccountReceivableForm } from "@/components/accounts-receivable/account-receivable-form";
import { AccountReceivableNfseSection } from "@/components/accounts-receivable/account-receivable-nfse-section";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { formatCompetenceMonth } from "@/lib/billing";
import { resolveClientBillingRecipients } from "@/lib/billing-comms";
import { formatCurrency, formatDate, toDateInputValue } from "@/lib/format-currency";
import { sanitizeReturnTo } from "@/lib/return-to";
import {
  accountReceivableStatusLabels,
  paymentMethodLabels,
} from "@/schemas/accounts-receivable";
import { getAccountReceivableById } from "@/server/dal/accounts-receivable";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listBillingCommunicationsByReceivable } from "@/server/dal/billing-communications";
import { listClientBillingOptions } from "@/server/dal/clients";
import { getContractById, listContractOptions } from "@/server/dal/contracts";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listIssuerOptions } from "@/server/dal/issuers";
import { listServiceInvoicesByAccountReceivable } from "@/server/dal/service-invoices";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type AccountReceivableDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function getReceivableTitle(
  contractName: string | null | undefined,
  contractId: string | null,
  description: string,
) {
  if (contractName) {
    return contractName;
  }

  if (contractId) {
    return "Contrato removido";
  }

  return description || "Cobrança avulsa";
}

export default async function AccountReceivableDetailPage({
  params,
  searchParams,
}: AccountReceivableDetailPageProps) {
  await requireCompanyPagePermission("accounts-receivable:read");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const returnTo = sanitizeReturnTo(query.returnTo);
  const backHref = returnTo ?? "/accounts-receivable";
  const receivable = await getAccountReceivableById(id);

  if (!receivable) {
    notFound();
  }

  const [
    clients,
    contracts,
    linkedContract,
    invoices,
    issuers,
    serviceProfiles,
    bankAccounts,
    incomeCategories,
    costCenters,
    communications,
  ] = await Promise.all([
    listClientBillingOptions(),
    listContractOptions(),
    receivable.contractId ? getContractById(receivable.contractId) : Promise.resolve(null),
    listServiceInvoicesByAccountReceivable(receivable.id),
    listIssuerOptions(),
    listCompanyIssuerServiceProfileOptions(),
    listBankAccountOptions(),
    listFinancialCategoryOptions("income"),
    listCostCenterOptions(),
    listBillingCommunicationsByReceivable(receivable.id),
  ]);

  const isEditable = receivable.status === "pending";
  const bankName = bankAccounts.find((b) => b.id === receivable.bankAccountId)?.name;
  const currentClient = clients.find((c) => c.id === receivable.clientId);
  const clientRecipients = currentClient
    ? resolveClientBillingRecipients(currentClient)
    : [];

  return (
    <div className="space-y-4">
      <PageHeader
        title={getReceivableTitle(
          linkedContract?.name,
          receivable.contractId,
          receivable.description,
        )}
        description={`Competência ${formatCompetenceMonth(receivable.competenceDate)} · ${formatCurrency(receivable.amount)} · ${accountReceivableStatusLabels[receivable.status]}${receivable.installmentNumber && receivable.installmentTotal ? ` · Parcela ${receivable.installmentNumber}/${receivable.installmentTotal}` : ""}`}
        actions={
          <Button variant="outline" asChild>
            <Link href={backHref}>Voltar</Link>
          </Button>
        }
      />

      <div className="grid gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs text-muted-foreground">Origem</p>
          <p className="font-medium">
            {receivable.origin === "batch_billing" ? "Faturamento em lote" : "Avulso"}
            {receivable.installmentNumber && receivable.installmentTotal
              ? ` (${receivable.installmentNumber}/${receivable.installmentTotal})`
              : ""}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Emissão / Vencimento</p>
          <p className="font-medium">
            {formatDate(receivable.issueDate)} → {formatDate(receivable.dueDate)}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Recebido / Acréscimos</p>
          <p className="font-medium tabular-nums">
            {receivable.paidAmount ? formatCurrency(receivable.paidAmount) : "R$ 0,00"}
            {Number(receivable.interestAmount) > 0 || Number(receivable.fineAmount) > 0
              ? ` (+${formatCurrency(Number(receivable.interestAmount) + Number(receivable.fineAmount))} juros/multa)`
              : ""}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">Pagamento / Conta</p>
          <p className="font-medium">
            {receivable.paymentMethod
              ? `${paymentMethodLabels[receivable.paymentMethod]}${receivable.paymentDate ? ` em ${formatDate(receivable.paymentDate)}` : ""}`
              : "Aguardando pagamento"}
            {bankName ? ` · ${bankName}` : ""}
          </p>
        </div>
      </div>

      <AccountReceivableForm
        key={`${receivable.id}-${receivable.updatedAt.toISOString()}`}
        mode="edit"
        accountReceivableId={receivable.id}
        backHref={backHref}
        returnTo={returnTo}
        clients={clients}
        contracts={contracts}
        issuers={issuers}
        serviceProfiles={serviceProfiles}
        bankAccounts={bankAccounts}
        incomeCategories={incomeCategories}
        costCenters={costCenters}
        readOnly={!isEditable}
        initial={{
          clientId: receivable.clientId,
          contractId: receivable.contractId ?? "",
          description: receivable.description,
          amount: receivable.amount,
          unconditionalDiscount: receivable.unconditionalDiscount,
          competenceMonth: formatCompetenceMonth(receivable.competenceDate),
          issueDate: toDateInputValue(receivable.issueDate),
          dueDate: toDateInputValue(receivable.dueDate),
          paymentMethod: receivable.paymentMethod ?? "",
          bankAccountId: receivable.bankAccountId ?? "",
          categoryId: receivable.categoryId ?? "",
          costCenterId: receivable.costCenterId ?? "",
          issuerId: receivable.issuerId ?? "",
          issuerServiceProfileId: receivable.issuerServiceProfileId ?? "",
          notes: receivable.notes ?? "",
        }}
      />

      <AccountReceivableNfseSection
        accountReceivableId={receivable.id}
        status={receivable.status}
        nfseStatus={receivable.nfseStatus}
        invoices={invoices}
      />

      <AccountReceivableBoletoSection
        key={`${receivable.id}-${receivable.boletoExternalId ?? "none"}-${receivable.withheldTotal ?? "0"}`}
        accountReceivableId={receivable.id}
        status={receivable.status}
        amount={receivable.amount}
        unconditionalDiscount={receivable.unconditionalDiscount}
        withheldTotal={receivable.withheldTotal}
        bankAccountId={receivable.bankAccountId}
        boletoProvider={receivable.boletoProvider}
        nossoNumero={receivable.nossoNumero}
        boletoExternalId={receivable.boletoExternalId}
        linhaDigitavel={receivable.linhaDigitavel}
        pixCopyPaste={receivable.pixCopyPaste}
        boletoPdfKey={receivable.boletoPdfKey}
        boletoGeneratedAt={receivable.boletoGeneratedAt}
        bankAccounts={bankAccounts}
      />

      <AccountReceivableCommunicationsSection
        accountReceivableId={receivable.id}
        status={receivable.status}
        publicPaymentToken={receivable.publicPaymentToken}
        billingDocumentsSentAt={receivable.billingDocumentsSentAt}
        clientRecipients={clientRecipients}
        communications={communications}
      />

      <AccountReceivableActions
        key={`${receivable.id}-${receivable.status}-${receivable.paidAmount ?? "0"}`}
        accountReceivableId={receivable.id}
        status={receivable.status}
        amount={receivable.amount}
        paidAmount={receivable.paidAmount}
        interestAmount={receivable.interestAmount}
        fineAmount={receivable.fineAmount}
        discountAmount={receivable.discountAmount}
        withheldTotal={receivable.withheldTotal}
        unconditionalDiscount={receivable.unconditionalDiscount}
        defaultBankAccountId={receivable.bankAccountId}
        defaultPaymentMethod={receivable.paymentMethod}
        bankAccounts={bankAccounts}
      />
    </div>
  );
}
