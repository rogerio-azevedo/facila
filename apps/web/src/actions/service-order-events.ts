"use server";

import { revalidatePath } from "next/cache";

import { serviceOrderCommentSchema } from "@/schemas/service-order-events";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { createServiceOrderEventRecord } from "@/server/dal/service-order-events";
import { getServiceOrderById } from "@/server/dal/service-orders";
import { can } from "@/server/policies";

export async function postServiceOrderCommentAction(input: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderCommentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Mensagem inválida." };
  }

  const order = await getServiceOrderById(parsed.data.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  await createServiceOrderEventRecord({
    companyId: ctx.companyId,
    serviceOrderId: order.id,
    eventType:
      parsed.data.visibility === "public" ? "comment_public" : "comment_internal",
    visibility: parsed.data.visibility,
    actorUserId: ctx.userId,
    message: parsed.data.message,
  });

  revalidatePath(`/service-orders/${order.id}`);
  if (parsed.data.visibility === "public") {
    revalidatePath(`/os/${order.publicToken}`);
  }
  return { success: true };
}
