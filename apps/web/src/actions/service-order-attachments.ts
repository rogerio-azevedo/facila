"use server";

import { revalidatePath } from "next/cache";

import { serviceOrderAttachmentMetaSchema } from "@/schemas/service-order-attachments";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  createServiceOrderAttachmentRecord,
  deleteServiceOrderAttachmentRecord,
  getServiceOrderAttachmentById,
} from "@/server/dal/service-order-attachments";
import { getServiceOrderById } from "@/server/dal/service-orders";
import { can } from "@/server/policies";
import {
  deleteServiceOrderAttachmentObject,
  uploadServiceOrderAttachment,
} from "@/server/storage/r2-service-orders";

export async function uploadServiceOrderAttachmentAction(formData: FormData) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const metaParsed = serviceOrderAttachmentMetaSchema.safeParse({
    serviceOrderId: formData.get("serviceOrderId"),
    kind: formData.get("kind") || "photo_after",
    visibility: formData.get("visibility") || "public",
    caption: formData.get("caption") || null,
  });

  if (!metaParsed.success) {
    return { error: "Metadados do anexo inválidos." };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "Selecione um arquivo para enviar." };
  }

  const order = await getServiceOrderById(metaParsed.data.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  try {
    const uploaded = await uploadServiceOrderAttachment({
      companyId: ctx.companyId,
      serviceOrderId: order.id,
      file,
    });

    await createServiceOrderAttachmentRecord({
      companyId: ctx.companyId,
      serviceOrderId: order.id,
      kind: metaParsed.data.kind,
      visibility: metaParsed.data.visibility,
      fileKey: uploaded.fileKey,
      fileName: uploaded.fileName,
      mimeType: uploaded.mimeType,
      fileSize: uploaded.fileSize,
      caption: metaParsed.data.caption ?? null,
      uploadedByUserId: ctx.userId,
    });

    revalidatePath(`/service-orders/${order.id}`);
    revalidatePath(`/os/${order.publicToken}`);
    return { success: true };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Erro ao enviar anexo.",
    };
  }
}

export async function deleteServiceOrderAttachmentAction(
  serviceOrderId: string,
  attachmentId: string,
) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const order = await getServiceOrderById(serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  const att = await getServiceOrderAttachmentById(attachmentId, ctx.companyId);
  if (!att) {
    return { error: "Anexo não encontrado." };
  }

  await deleteServiceOrderAttachmentRecord(attachmentId, ctx.companyId);
  await deleteServiceOrderAttachmentObject(att.fileKey);

  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath(`/os/${order.publicToken}`);
  return { success: true };
}
