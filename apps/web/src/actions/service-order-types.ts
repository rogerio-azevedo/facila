"use server";

import { serviceOrderSegmentPackSchema } from "@facila/shared";
import { revalidatePath } from "next/cache";

import { SEGMENT_PACK_DEFINITIONS } from "@/lib/service-orders-helpers";
import { serviceOrderTypeSchema } from "@/schemas/service-order-types";
import { createChecklistTemplate } from "@/server/dal/checklist-templates";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  createServiceOrderType,
  deleteServiceOrderType,
} from "@/server/dal/service-order-types";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export async function createServiceOrderTypeAction(input: unknown) {
  const parsed = serviceOrderTypeSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos do tipo de OS." };
  }

  try {
    const created = await createServiceOrderType(parsed.data);
    revalidatePath("/service-orders/settings");
    revalidatePath("/service-orders");
    return { success: true, id: created.id };
  } catch {
    return { error: "Não foi possível criar o tipo de OS." };
  }
}

export async function deleteServiceOrderTypeAction(id: string) {
  try {
    await deleteServiceOrderType(id);
    revalidatePath("/service-orders/settings");
    revalidatePath("/service-orders");
    return { success: true };
  } catch {
    return { error: "Não foi possível remover o tipo de OS." };
  }
}

export async function installSegmentPackAction(packKey: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const parsed = serviceOrderSegmentPackSchema.safeParse(packKey);
  if (!parsed.success) {
    return { error: "Pack de segmento inválido." };
  }

  const pack = SEGMENT_PACK_DEFINITIONS.find((p) => p.key === parsed.data);
  if (!pack) {
    return { error: "Pack de segmento não encontrado." };
  }

  try {
    await db.transaction(async (tx) => {
      const createdChecklists = [];
      for (const cl of pack.checklists) {
        const record = await createChecklistTemplate(
          {
            name: cl.name,
            description: cl.description,
            segmentPack: pack.key,
            itemsSchema: cl.items,
            active: true,
          },
          tx,
        );
        createdChecklists.push(record);
      }

      for (const typeDef of pack.types) {
        const defaultChecklist =
          typeDef.checklistIndex !== undefined
            ? createdChecklists[typeDef.checklistIndex]
            : undefined;

        await createServiceOrderType(
          {
            name: typeDef.name,
            color: typeDef.color,
            category: typeDef.category,
            defaultSlaResponseHours: typeDef.defaultSlaResponseHours,
            defaultSlaResolutionHours: typeDef.defaultSlaResolutionHours,
            defaultDurationMinutes: typeDef.defaultDurationMinutes,
            defaultBillingMode: typeDef.defaultBillingMode,
            requiresQuoteApproval: typeDef.requiresQuoteApproval,
            defaultChecklistTemplateId: defaultChecklist?.id ?? null,
            segmentPack: pack.key,
            active: true,
          },
          tx,
        );
      }
    });

    revalidatePath("/service-orders");
    revalidatePath("/service-orders/settings");
    return { success: true };
  } catch {
    return { error: "Não foi possível instalar o pack de segmento." };
  }
}
