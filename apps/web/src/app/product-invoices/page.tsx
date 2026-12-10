import { and, desc, eq, isNull } from "drizzle-orm";

import { ProductInvoicesWorkspace } from "@/components/product-invoices/product-invoices-workspace";
import { productInvoiceListQuerySchema } from "@/schemas/product-invoices";
import { listClientOptions } from "@/server/dal/clients";
import { listEnabledIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { listIssuerOptions } from "@/server/dal/issuers";
import { listProductInvoices } from "@/server/dal/product-invoices";
import { db } from "@/server/db";
import { salesOrders } from "@/server/db/schema";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ProductInvoicesPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ProductInvoicesPage({
  searchParams,
}: ProductInvoicesPageProps) {
  const ctx = await requireCompanyPagePermission("product-invoices:read");
  const rawParams = await searchParams;
  const query = productInvoiceListQuerySchema.parse({
    q: typeof rawParams.q === "string" ? rawParams.q : "",
    status: typeof rawParams.status === "string" ? rawParams.status : "all",
    environment:
      typeof rawParams.environment === "string" ? rawParams.environment : "all",
  });

  const [invoicesRes, enabledNfeSettings, issuers, clients, pendingSalesOrders] =
    await Promise.all([
      listProductInvoices(query),
      listEnabledIssuerNfeSettings(),
      listIssuerOptions(),
      listClientOptions(),
      db
        .select()
        .from(salesOrders)
        .where(
          and(
            eq(salesOrders.companyId, ctx.companyId),
            eq(salesOrders.status, "confirmed"),
            isNull(salesOrders.archivedAt),
          ),
        )
        .orderBy(desc(salesOrders.orderNumber))
        .limit(50),
    ]);

  const issuerMap = new Map(
    issuers.map((i) => [i.id, i.tradeName || i.legalName]),
  );
  const clientMap = new Map(clients.map((c) => [c.id, c.name]));

  const enabledIssuerOptions = enabledNfeSettings.map((s) => ({
    id: s.issuerId,
    name: issuerMap.get(s.issuerId) ?? "Emissor",
    environment: s.nfeEnvironment,
    series: s.defaultSeries,
  }));

  const serializedInvoices = invoicesRes.items.map((inv) => ({
    id: inv.id,
    series: inv.series,
    number: inv.number,
    environment: inv.environment,
    finNfe: inv.finNfe,
    natOp: inv.natOp,
    status: inv.status,
    accessKey: inv.accessKey,
    protocol: inv.protocol,
    cStat: inv.cStat,
    xMotivo: inv.xMotivo,
    issuerName: issuerMap.get(inv.issuerId) ?? "Emissor",
    clientName: inv.recipientSnapshot?.name ?? clientMap.get(inv.clientId) ?? "Cliente",
    totalAmount: inv.totalsSnapshot?.vNF ?? 0,
    issuedAt: inv.issuedAt.toISOString(),
    hasXml: Boolean(inv.nfeProcXmlKey || inv.signedXmlKey),
  }));

  const eligibleSalesOrders = pendingSalesOrders.map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    clientName: clientMap.get(o.clientId) ?? "Cliente",
    operationType: o.operationType,
    natOp: o.natOp,
    totalAmount: Number(o.totalOrderAmount),
    issuerId: o.issuerId,
  }));

  return (
    <ProductInvoicesWorkspace
      invoices={serializedInvoices}
      total={invoicesRes.total}
      query={query}
      enabledIssuers={enabledIssuerOptions}
      eligibleSalesOrders={eligibleSalesOrders}
    />
  );
}
