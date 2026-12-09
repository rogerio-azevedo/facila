import "server-only";

import { findPublicPaymentByServiceOrderIdInternal } from "@/server/dal/accounts-receivable";
import { getAddressByIdInternal } from "@/server/dal/addresses";
import { getClientContactInfoInternal } from "@/server/dal/clients";
import { getCompanyById } from "@/server/dal/companies";
import { listServiceOrderAttachments } from "@/server/dal/service-order-attachments";
import { listServiceOrderChecklists } from "@/server/dal/service-order-checklists";
import { listServiceOrderEvents } from "@/server/dal/service-order-events";
import { listServiceOrderItems } from "@/server/dal/service-order-items";
import { getServiceOrderTypeByIdInternal } from "@/server/dal/service-order-types";
import { getServiceOrderByPublicToken } from "@/server/dal/service-orders";
import { getUserById } from "@/server/dal/users";
import { getServiceOrderAttachmentSignedUrl } from "@/server/storage/r2-service-orders";

export async function loadPublicServiceOrderByToken(
  token: string,
  options: { includeAttachmentUrls?: boolean } = {},
) {
  const order = await getServiceOrderByPublicToken(token);
  if (!order) {
    return null;
  }

  const [
    company,
    client,
    address,
    osType,
    technician,
    items,
    checklists,
    events,
    attachments,
    paymentLink,
  ] = await Promise.all([
    getCompanyById(order.companyId),
    getClientContactInfoInternal(order.clientId, order.companyId),
    order.addressId
      ? getAddressByIdInternal(order.addressId, order.companyId)
      : Promise.resolve(null),
    order.typeId
      ? getServiceOrderTypeByIdInternal(order.typeId, order.companyId)
      : Promise.resolve(undefined),
    order.assignedTechnicianId
      ? getUserById(order.assignedTechnicianId)
      : Promise.resolve(undefined),
    listServiceOrderItems(order.id, order.companyId),
    listServiceOrderChecklists(order.id, order.companyId),
    listServiceOrderEvents(order.id, order.companyId, { publicOnly: true }),
    listServiceOrderAttachments(order.id, order.companyId, { publicOnly: true }),
    findPublicPaymentByServiceOrderIdInternal(order.id, order.companyId),
  ]);

  if (!company) {
    return null;
  }

  const signedAttachments = options.includeAttachmentUrls
    ? await Promise.all(
        attachments.map(async (att) => ({
          id: att.id,
          kind: att.kind,
          fileName: att.fileName,
          mimeType: att.mimeType,
          caption: att.caption,
          createdAt: att.createdAt.toISOString(),
          url: await getServiceOrderAttachmentSignedUrl(att.fileKey),
        })),
      )
    : [];

  const addressLabel = address
    ? `${address.street}, ${address.number}${address.complement ? ` - ${address.complement}` : ""} — ${address.neighborhood}, ${address.city}/${address.state}`
    : null;

  return {
    order,
    company: {
      name: company.name,
      legalName: company.legalName,
      document: company.document,
      email: company.email,
      phone: company.phone,
      logoUrl: company.logoUrl,
    },
    client: {
      name: client?.name ?? "Cliente",
      document: client?.document ?? null,
    },
    addressLabel,
    typeName: osType?.name ?? null,
    technicianName: technician?.name ?? null,
    items,
    checklists,
    events,
    signedAttachments,
    paymentLink,
  };
}
