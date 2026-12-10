import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { ServiceInvoiceDetailSection } from "@/components/service-invoices/service-invoice-detail-section";
import { Button } from "@/components/ui/button";
import { formatCompetenceMonth } from "@/lib/billing";
import { formatCurrency } from "@/lib/format-currency";
import { formatServiceInvoiceNumber } from "@/lib/parse-nfse-access-key";
import { serviceInvoiceStatusLabels } from "@/schemas/service-invoices";
import { getAccountReceivableById } from "@/server/dal/accounts-receivable";
import { getClientById } from "@/server/dal/clients";
import { getIssuerById } from "@/server/dal/issuers";
import { getProxyCertificateSummary } from "@/server/dal/proxy-certificates";
import { getServiceInvoiceById } from "@/server/dal/service-invoices";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ServiceInvoiceDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ServiceInvoiceDetailPage({
  params,
}: ServiceInvoiceDetailPageProps) {
  await requireCompanyPagePermission("accounts-receivable:read");
  const { id } = await params;
  const invoice = await getServiceInvoiceById(id);

  if (!invoice) {
    notFound();
  }

  const [accountReceivable, issuer, signedByIssuer, signedByProxyCertificate] = await Promise.all([
    getAccountReceivableById(invoice.accountReceivableId),
    getIssuerById(invoice.issuerId),
    invoice.signedByIssuerId && invoice.signedByIssuerId !== invoice.issuerId
      ? getIssuerById(invoice.signedByIssuerId)
      : Promise.resolve(null),
    invoice.signedByProxyCertificateId
      ? getProxyCertificateSummary(invoice.signedByProxyCertificateId)
      : Promise.resolve(null),
  ]);

  if (!accountReceivable) {
    notFound();
  }

  const client = await getClientById(accountReceivable.clientId);
  const signedByProxyName = signedByProxyCertificate
    ? `${signedByProxyCertificate.label} (${signedByProxyCertificate.holderType === "cpf" ? "e-CPF" : "e-CNPJ"})`
    : signedByIssuer
      ? signedByIssuer.tradeName || signedByIssuer.legalName
      : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`NFS-e ${formatServiceInvoiceNumber(invoice)}`}
        description={`${serviceInvoiceStatusLabels[invoice.status]} · ${formatCompetenceMonth(accountReceivable.competenceDate)} · ${formatCurrency(accountReceivable.amount)}`}
        actions={
          <Button variant="outline" asChild>
            <Link href="/service-invoices">Voltar</Link>
          </Button>
        }
      />

      <ServiceInvoiceDetailSection
        invoice={invoice}
        accountReceivable={{
          id: accountReceivable.id,
          description: accountReceivable.description,
          amount: accountReceivable.amount,
          competenceDate: accountReceivable.competenceDate,
        }}
        clientName={client?.name ?? "-"}
        issuerName={issuer?.legalName ?? "-"}
        signedByIssuerName={signedByProxyName}
      />
    </div>
  );
}
