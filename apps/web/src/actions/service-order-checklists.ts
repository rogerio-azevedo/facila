"use server";

import { revalidatePath } from "next/cache";

import { serviceOrderChecklistAnswerSchema } from "@/schemas/service-order-checklists";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  getServiceOrderChecklistById,
  updateServiceOrderChecklistItems,
} from "@/server/dal/service-order-checklists";
import { getServiceOrderById } from "@/server/dal/service-orders";
import { can } from "@/server/policies";

export async function answerChecklistItemAction(input: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderChecklistAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Resposta de checklist inválida." };
  }

  const checklist = await getServiceOrderChecklistById(
    parsed.data.checklistId,
    ctx.companyId,
  );
  if (!checklist) {
    return { error: "Checklist não encontrado." };
  }

  const order = await getServiceOrderById(checklist.serviceOrderId);
  if (!order) {
    return { error: "Ordem de serviço não encontrada." };
  }

  const nextItems = checklist.items.map((entry) =>
    entry.id === parsed.data.itemId
      ? {
          ...entry,
          status: parsed.data.status,
          value: parsed.data.value ?? entry.value ?? null,
          note: parsed.data.note !== undefined ? parsed.data.note : entry.note ?? null,
          answeredAt: new Date().toISOString(),
        }
      : entry,
  );

  await updateServiceOrderChecklistItems(checklist.id, ctx.companyId, nextItems);

  revalidatePath(`/service-orders/${order.id}`);
  revalidatePath(`/os/${order.publicToken}`);
  return { success: true };
}
