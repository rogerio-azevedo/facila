import { notFound } from "next/navigation";

import { ProductInvoiceDetailWorkspace } from "@/components/product-invoices/product-invoice-detail-workspace";
import { getIssuerById } from "@/server/dal/issuers";
import { listProductInvoiceEvents } from "@/server/dal/product-invoice-events";
import { listProductInvoiceItems } from "@/server/dal/product-invoice-items";
import { getProductInvoiceById } from "@/server/dal/product-invoices";
import { getSalesOrderById } from "@/server/dal/sales-orders";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ProductInvoiceDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ProductInvoiceDetailPage({
  params,
}: ProductInvoiceDetailPageProps) {
  const ctx = await requireCompanyPagePermission("product-invoices:read");
  const { id } = await params;
  const invoice = await getProductInvoiceById(id);
  if (!invoice) {
    notFound();
  }

  const [issuer, items, events, salesOrder] = await Promise.all([
    getIssuerById(invoice.issuerId),
    listProductInvoiceItems(invoice.id, ctx.companyId),
    listProductInvoiceEvents(invoice.id, ctx.companyId),
    invoice.salesOrderId
      ? getSalesOrderById(invoice.salesOrderId).catch(() => undefined)
      : Promise.resolve(undefined),
  ]);

  return (
    <ProductInvoiceDetailWorkspace
      invoice={{
        id: invoice.id,
        series: invoice.series,
        number: invoice.number,
        environment: invoice.environment,
        finNfe: invoice.finNfe,
        natOp: invoice.natOp,
        status: invoice.status,
        accessKey: invoice.accessKey,
        referencedAccessKey: invoice.referencedAccessKey,
        authority: invoice.authority,
        cStat: invoice.cStat,
        xMotivo: invoice.xMotivo,
        protocol: invoice.protocol,
        receiptNumber: invoice.receiptNumber,
        salesOrderId: invoice.salesOrderId,
        serviceOrderId: invoice.serviceOrderId,
        issuedAt: invoice.issuedAt.toISOString(),
        authorizedAt: invoice.authorizedAt?.toISOString() ?? null,
        canceledAt: invoice.canceledAt?.toISOString() ?? null,
        hasXml: Boolean(invoice.nfeProcXmlKey || invoice.signedXmlKey),
        recipient: invoice.recipientSnapshot,
        totals: invoice.totalsSnapshot,
        transport: invoice.transportSnapshot,
        duplicates: invoice.billingDuplicatesSnapshot ?? [],
        additionalInfo: invoice.additionalInfo,
      }}
      issuerName={issuer ? issuer.tradeName || issuer.legalName : "Emissor"}
      issuerCnpj={issuer?.cnpj ?? ""}
      salesOrder={
        salesOrder
          ? {
              id: salesOrder.id,
              orderNumber: salesOrder.orderNumber,
              status: salesOrder.status,
            }
          : null
      }
      items={items.map((it) => ({
        id: it.id,
        lineNumber: it.lineNumber,
        sku: it.sku,
        description: it.description,
        ncm: it.ncm,
        cfop: it.cfop,
        csosn: it.csosn ?? it.icmsCst ?? "102",
        unit: it.unit,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        totalPrice: Number(it.totalPrice),
        infAdProd: it.infAdProd,
      }))}
      events={events.map((ev) => ({
        id: ev.id,
        eventType: ev.eventType,
        tpEvento: ev.tpEvento,
        seqNumber: ev.seqNumber,
        status: ev.status,
        textContent: ev.textContent,
        cStat: ev.cStat,
        xMotivo: ev.xMotivo,
        protocol: ev.protocol,
        createdAt: ev.createdAt.toISOString(),
      }))}
    />
  );
}
