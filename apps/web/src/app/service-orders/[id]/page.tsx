import { and, desc, eq, isNull } from "drizzle-orm";
import { forbidden, notFound, redirect } from "next/navigation";
import QRCode from "qrcode";

import { ServiceOrderDetailWorkspace } from "@/components/service-orders/service-order-detail-workspace";
import { getAddressByIdInternal } from "@/server/dal/addresses";
import { getClientContactInfoInternal } from "@/server/dal/clients";
import { getCompanyById } from "@/server/dal/companies";
import { listCompanyTechnicianOptions } from "@/server/dal/company-members";
import { ForbiddenError, getCurrentContext } from "@/server/dal/context";
import { getContractById } from "@/server/dal/contracts";
import { listEnabledIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { listProductInvoicesByServiceOrderId } from "@/server/dal/product-invoices";
import { listProductOptions } from "@/server/dal/products";
import { listServiceCatalog } from "@/server/dal/service-catalog";
import { listServiceOrderAttachments } from "@/server/dal/service-order-attachments";
import { listServiceOrderChecklists } from "@/server/dal/service-order-checklists";
import { listServiceOrderEvents } from "@/server/dal/service-order-events";
import { listServiceOrderItems } from "@/server/dal/service-order-items";
import { getServiceOrderTypeById } from "@/server/dal/service-order-types";
import { getServiceOrderById } from "@/server/dal/service-orders";
import { listStockLocations } from "@/server/dal/stock-locations";
import { getUserById } from "@/server/dal/users";
import { db } from "@/server/db";
import { salesOrders } from "@/server/db/schema";
import { can } from "@/server/policies";
import { getServiceOrderAttachmentSignedUrl } from "@/server/storage/r2-service-orders";

type ServiceOrderDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ServiceOrderDetailPage({
  params,
}: ServiceOrderDetailPageProps) {
  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.kind !== "company" || (!can(ctx, "service-orders:read") && ctx.role !== "technician")) {
    forbidden();
  }
  const { id } = await params;
  const canManage = can(ctx, "service-orders:manage");

  let order: Awaited<ReturnType<typeof getServiceOrderById>>;
  let orderForbidden = false;
  try {
    order = await getServiceOrderById(id);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      orderForbidden = true;
    } else {
      throw err;
    }
  }
  if (orderForbidden) {
    forbidden();
  }
  if (!order) {
    notFound();
  }

  const [
    company,
    client,
    address,
    contract,
    osType,
    assignedTech,
    items,
    checklists,
    events,
    attachments,
    products,
    servicesResult,
    locations,
    technicians,
    linkedSalesOrders,
    linkedProductInvoices,
    enabledNfeSettings,
  ] = await Promise.all([
    getCompanyById(ctx.companyId),
    getClientContactInfoInternal(order.clientId, ctx.companyId),
    order.addressId
      ? getAddressByIdInternal(order.addressId, ctx.companyId)
      : Promise.resolve(null),
    order.contractId && can(ctx, "contracts:read")
      ? getContractById(order.contractId)
      : Promise.resolve(null),
    order.typeId ? getServiceOrderTypeById(order.typeId) : Promise.resolve(undefined),
    order.assignedTechnicianId
      ? getUserById(order.assignedTechnicianId)
      : Promise.resolve(undefined),
    listServiceOrderItems(order.id, ctx.companyId),
    listServiceOrderChecklists(order.id, ctx.companyId),
    listServiceOrderEvents(order.id, ctx.companyId),
    listServiceOrderAttachments(order.id, ctx.companyId),
    listProductOptions(),
    listServiceCatalog({ q: "", status: "active" }),
    listStockLocations(),
    can(ctx, "company-members:directory") ? listCompanyTechnicianOptions() : Promise.resolve([]),
    can(ctx, "sales-orders:read")
      ? db
          .select()
          .from(salesOrders)
          .where(
            and(
              eq(salesOrders.companyId, ctx.companyId),
              eq(salesOrders.serviceOrderId, order.id),
              isNull(salesOrders.archivedAt),
            ),
          )
          .orderBy(desc(salesOrders.orderNumber))
      : Promise.resolve([]),
    can(ctx, "product-invoices:read")
      ? listProductInvoicesByServiceOrderId(order.id, ctx.companyId)
      : Promise.resolve([]),
    can(ctx, "product-invoices:read")
      ? listEnabledIssuerNfeSettings()
      : Promise.resolve([]),
  ]);

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const publicUrl = `${appUrl}/os/${order.publicToken}`;

  const [qrDataUrl, signedAttachments] = await Promise.all([
    QRCode.toDataURL(publicUrl, {
      width: 180,
      margin: 1,
      color: { dark: "#003366", light: "#FFFFFF" },
    }).catch(() => null),
    Promise.all(
      attachments.map(async (att) => ({
        id: att.id,
        kind: att.kind,
        visibility: att.visibility,
        fileName: att.fileName,
        mimeType: att.mimeType,
        caption: att.caption,
        createdAt: att.createdAt.toISOString(),
        url: await getServiceOrderAttachmentSignedUrl(att.fileKey),
      })),
    ),
  ]);

  return (
    <ServiceOrderDetailWorkspace
      canManage={canManage}
      companyName={company?.name ?? "Facila"}
      publicUrl={publicUrl}
      qrDataUrl={qrDataUrl}
      order={{
        id: order.id,
        code: order.code,
        title: order.title,
        description: order.description,
        status: order.status,
        priority: order.priority,
        publicToken: order.publicToken,
        assignedTechnicianId: order.assignedTechnicianId,
        slaResolutionDueAt: order.slaResolutionDueAt
          ? order.slaResolutionDueAt.toISOString()
          : null,
        scheduledStartAt: order.scheduledStartAt ? order.scheduledStartAt.toISOString() : null,
        checkedInAt: order.checkedInAt ? order.checkedInAt.toISOString() : null,
        completedAt: order.completedAt ? order.completedAt.toISOString() : null,
        laborMinutes: order.laborMinutes,
        quoteApprovedAt: order.quoteApprovedAt ? order.quoteApprovedAt.toISOString() : null,
        quoteApprovedByName: order.quoteApprovedByName,
        technicalReport: order.technicalReport,
        customerSummary: order.customerSummary,
        internalNotes: order.internalNotes,
        customerSignedAt: order.customerSignedAt ? order.customerSignedAt.toISOString() : null,
        customerSignedByName: order.customerSignedByName,
        customerSignatureDataUrl: order.customerSignatureDataUrl,
        customerRating: order.customerRating,
        customerFeedback: order.customerFeedback,
        reworkOfServiceOrderId: order.reworkOfServiceOrderId,
      }}
      client={{
        id: order.clientId,
        name: client?.name ?? "Cliente",
        phone: client?.phone ?? null,
        email: client?.email ?? client?.financialEmail ?? null,
      }}
      address={
        address
          ? {
              label: `${address.street}, ${address.number}${address.complement ? ` - ${address.complement}` : ""} — ${address.neighborhood}, ${address.city}/${address.state}`,
              latitude: address.latitude,
              longitude: address.longitude,
            }
          : null
      }
      contractName={contract?.name ?? null}
      typeName={osType?.name ?? null}
      defaultBillingMode={osType?.defaultBillingMode ?? "billable_now"}
      technicianName={assignedTech?.name ?? assignedTech?.email ?? null}
      items={items.map((i) => ({
        id: i.id,
        itemKind: i.itemKind,
        description: i.description,
        unit: i.unit,
        quantity: Number(i.quantity),
        unitPrice: Number(i.unitPrice),
        totalPrice: Number(i.totalPrice),
        serialNumbers: i.serialNumbers,
        billingMode: i.billingMode,
        approvalStatus: i.approvalStatus,
        stockDeductedAt: i.stockDeductedAt ? i.stockDeductedAt.toISOString() : null,
      }))}
      checklists={checklists.map((c) => ({
        id: c.id,
        title: c.title,
        items: c.items,
        completedCount: c.completedCount,
        totalCount: c.totalCount,
        hasNonConformity: c.hasNonConformity,
      }))}
      events={events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        visibility: e.visibility,
        actorLabel: e.actorLabel,
        message: e.message,
        createdAt: e.createdAt.toISOString(),
      }))}
      attachments={signedAttachments}
      products={products}
      services={servicesResult.items.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        unit: s.unit,
        unitPrice: s.unitPrice,
      }))}
      locations={locations.map((l) => ({ id: l.id, name: l.name }))}
      technicians={technicians.map((t) => ({ userId: t.userId, name: t.name }))}
      linkedSalesOrders={linkedSalesOrders.map((so) => ({
        id: so.id,
        orderNumber: so.orderNumber,
        operationType: so.operationType,
        natOp: so.natOp,
        status: so.status,
        totalAmount: Number(so.totalOrderAmount),
        issuerId: so.issuerId,
        activeProductInvoiceId: so.activeProductInvoiceId,
      }))}
      linkedProductInvoices={linkedProductInvoices.map((inv) => ({
        id: inv.id,
        salesOrderId: inv.salesOrderId,
        series: inv.series,
        number: inv.number,
        status: inv.status,
        environment: inv.environment,
        hasAccessKey: Boolean(inv.accessKey),
      }))}
      enabledNfeIssuerIds={enabledNfeSettings.map((s) => s.issuerId)}
    />
  );
}
