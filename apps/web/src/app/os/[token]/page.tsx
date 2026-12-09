import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicServiceOrderView } from "@/components/public/public-service-order-view";
import { loadPublicServiceOrderByToken } from "@/server/service-orders/public-service-order";

export const dynamic = "force-dynamic";

type PublicServiceOrderPageProps = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({
  params,
}: PublicServiceOrderPageProps): Promise<Metadata> {
  const { token } = await params;
  const loaded = await loadPublicServiceOrderByToken(token);

  return {
    title: loaded
      ? `${loaded.order.code} — ${loaded.company.name}`
      : "Ordem de Serviço não encontrada",
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function PublicServiceOrderPage({
  params,
}: PublicServiceOrderPageProps) {
  const { token } = await params;
  const loaded = await loadPublicServiceOrderByToken(token, {
    includeAttachmentUrls: true,
  });

  if (!loaded) {
    notFound();
  }

  return (
    <PublicServiceOrderView
      token={token}
      company={loaded.company}
      client={loaded.client}
      addressLabel={loaded.addressLabel}
      typeName={loaded.typeName}
      technicianName={loaded.technicianName}
      order={{
        code: loaded.order.code,
        title: loaded.order.title,
        description: loaded.order.description,
        status: loaded.order.status,
        priority: loaded.order.priority,
        createdAt: loaded.order.createdAt.toISOString(),
        scheduledStartAt: loaded.order.scheduledStartAt
          ? loaded.order.scheduledStartAt.toISOString()
          : null,
        enRouteAt: loaded.order.enRouteAt ? loaded.order.enRouteAt.toISOString() : null,
        checkedInAt: loaded.order.checkedInAt
          ? loaded.order.checkedInAt.toISOString()
          : null,
        completedAt: loaded.order.completedAt
          ? loaded.order.completedAt.toISOString()
          : null,
        laborMinutes: loaded.order.laborMinutes,
        quoteApprovedAt: loaded.order.quoteApprovedAt
          ? loaded.order.quoteApprovedAt.toISOString()
          : null,
        quoteApprovedByName: loaded.order.quoteApprovedByName,
        quoteRejectionReason: loaded.order.quoteRejectionReason,
        technicalReport: loaded.order.technicalReport,
        customerSummary: loaded.order.customerSummary,
        customerSignedAt: loaded.order.customerSignedAt
          ? loaded.order.customerSignedAt.toISOString()
          : null,
        customerSignedByName: loaded.order.customerSignedByName,
        customerSignatureDataUrl: loaded.order.customerSignatureDataUrl,
        customerRating: loaded.order.customerRating,
        customerFeedback: loaded.order.customerFeedback,
      }}
      items={loaded.items.map((item) => ({
        id: item.id,
        itemKind: item.itemKind,
        description: item.description,
        unit: item.unit,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        totalPrice: Number(item.totalPrice),
        serialNumbers: item.serialNumbers,
        billingMode: item.billingMode,
        approvalStatus: item.approvalStatus,
      }))}
      checklists={loaded.checklists.map((c) => ({
        id: c.id,
        title: c.title,
        items: c.items,
        completedCount: c.completedCount,
        totalCount: c.totalCount,
        hasNonConformity: c.hasNonConformity,
      }))}
      events={loaded.events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        actorLabel: e.actorLabel,
        message: e.message,
        createdAt: e.createdAt.toISOString(),
      }))}
      attachments={loaded.signedAttachments.filter(
        (att): att is typeof att & { url: string } => Boolean(att.url),
      )}
      paymentLink={
        loaded.paymentLink
          ? {
              token: loaded.paymentLink.publicPaymentToken,
              amount: Number(loaded.paymentLink.amount),
              status: loaded.paymentLink.status,
              dueDateYmd: loaded.paymentLink.dueDate.toISOString().slice(0, 10),
            }
          : null
      }
    />
  );
}
