import "server-only";

import {
  canTransitionServiceOrder,
  type MobileSyncMutationResult,
} from "@facila/shared";

import { serviceOrderStatusLabels } from "@/lib/service-orders-helpers";
import type { MobileSyncMutationInput } from "@/schemas/mobile-sync-mutations";
import {
  findMobileSyncMutation,
  recordMobileSyncMutation,
} from "@/server/dal/mobile-sync-mutations";
import { getProductByIdForCompanyInternal } from "@/server/dal/products";
import { getServiceCatalogByIdForCompanyInternal } from "@/server/dal/service-catalog";
import { createServiceOrderAttachmentRecord } from "@/server/dal/service-order-attachments";
import {
  getServiceOrderChecklistById,
  updateServiceOrderChecklistItems,
} from "@/server/dal/service-order-checklists";
import { createServiceOrderEventRecord } from "@/server/dal/service-order-events";
import { createServiceOrderItemRecord } from "@/server/dal/service-order-items";
import {
  getServiceOrderForActorInternal,
  updateServiceOrderRecord,
} from "@/server/dal/service-orders";
import { listTechnicianStockLocationsInternal } from "@/server/dal/stock-locations";
import { db } from "@/server/db";
import type { AuthenticatedMobileContext } from "@/server/mobile/auth";
import { R2_PREFIX } from "@/server/storage/r2-client";

export async function applyMobileSyncMutations(
  actor: AuthenticatedMobileContext,
  mutations: MobileSyncMutationInput[],
): Promise<MobileSyncMutationResult[]> {
  const results: MobileSyncMutationResult[] = [];

  for (const mutation of mutations) {
    try {
      const existing = await findMobileSyncMutation(
        actor.companyId,
        mutation.clientMutationId,
      );
      if (existing) {
        results.push({
          clientMutationId: mutation.clientMutationId,
          status: "duplicate",
          serverEntityId: existing.entityId ?? undefined,
        });
        continue;
      }

      const order = await getServiceOrderForActorInternal(mutation.serviceOrderId, actor);
      if (!order) {
        results.push({
          clientMutationId: mutation.clientMutationId,
          status: "error",
          error: "Ordem de serviço não encontrada ou sem permissão.",
        });
        continue;
      }

      const appliedEntityId = await db.transaction(async (tx) => {
        const now = mutation.occurredAt ? new Date(mutation.occurredAt) : new Date();
        const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
        let entityId: string = order.id;

        switch (mutation.type) {
          case "transition_status": {
            if (mutation.nextStatus === "invoiced" && actor.role === "technician") {
              throw new Error("Técnico não pode faturar OS pelo aplicativo.");
            }
            if (!canTransitionServiceOrder(order.status, mutation.nextStatus)) {
              throw new Error(
                `Transição inválida: ${serviceOrderStatusLabels[order.status]} → ${serviceOrderStatusLabels[mutation.nextStatus]}.`,
              );
            }

            const patch: Record<string, unknown> = { status: mutation.nextStatus };
            if (mutation.nextStatus === "en_route" && !order.enRouteAt) {
              patch.enRouteAt = safeNow;
            }
            if (mutation.nextStatus === "in_progress") {
              if (!order.checkedInAt) patch.checkedInAt = safeNow;
              if (mutation.latitude != null) patch.checkedInLat = mutation.latitude;
              if (mutation.longitude != null) patch.checkedInLng = mutation.longitude;
            }
            if (mutation.nextStatus === "completed") {
              patch.completedAt = safeNow;
              if (order.checkedInAt && !order.laborMinutes) {
                patch.laborMinutes = Math.max(
                  1,
                  Math.round(
                    (safeNow.getTime() - new Date(order.checkedInAt).getTime()) / 60_000,
                  ),
                );
              }
            }

            await updateServiceOrderRecord(order.id, actor.companyId, patch, tx);
            await createServiceOrderEventRecord(
              {
                companyId: actor.companyId,
                serviceOrderId: order.id,
                eventType:
                  mutation.nextStatus === "in_progress" && !order.checkedInAt
                    ? "checkin"
                    : mutation.nextStatus === "completed"
                      ? "checkout"
                      : "status_change",
                visibility: "public",
                actorUserId: actor.userId,
                message:
                  mutation.note?.trim() ||
                  `Status atualizado em campo: ${serviceOrderStatusLabels[order.status]} → ${serviceOrderStatusLabels[mutation.nextStatus]}.`,
                payload: {
                  from: order.status,
                  to: mutation.nextStatus,
                  lat: mutation.latitude ?? undefined,
                  lng: mutation.longitude ?? undefined,
                  source: "mobile",
                },
              },
              tx,
            );
            break;
          }

          case "update_checklist_item": {
            const checklist = await getServiceOrderChecklistById(
              mutation.checklistId,
              actor.companyId,
              tx,
            );
            if (!checklist || checklist.serviceOrderId !== order.id) {
              throw new Error("Checklist não encontrado nesta OS.");
            }

            const updatedItems = checklist.items.map((entry) =>
              entry.id === mutation.itemId
                ? {
                    ...entry,
                    status: mutation.status,
                    value: mutation.value ?? entry.value ?? null,
                    note: mutation.note ?? entry.note ?? null,
                    answeredAt: safeNow.toISOString(),
                  }
                : entry,
            );
            await updateServiceOrderChecklistItems(
              checklist.id,
              actor.companyId,
              updatedItems,
              tx,
            );
            await updateServiceOrderRecord(order.id, actor.companyId, {}, tx);
            entityId = checklist.id;
            break;
          }

          case "add_item": {
            let unitCost = 0;
            let unitPrice = mutation.unitPrice;
            let description = mutation.description;
            let unit = mutation.unit;
            let stockLocationId: string | null = null;

            if (mutation.itemKind === "product" && mutation.productId) {
              const prod = await getProductByIdForCompanyInternal(
                mutation.productId,
                actor.companyId,
                tx,
              );
              if (prod) {
                unitCost = Number(prod.costPrice ?? 0);
                if (unitPrice === 0) unitPrice = Number(prod.unitPrice ?? 0);
                if (!description) description = prod.name;
                if (!unit) unit = prod.unit;
              }
              const vans = await listTechnicianStockLocationsInternal(
                actor.companyId,
                actor.userId,
                tx,
              );
              stockLocationId = vans[0]?.id ?? null;
            } else if (mutation.itemKind === "service" && mutation.serviceCatalogId) {
              const srv = await getServiceCatalogByIdForCompanyInternal(
                mutation.serviceCatalogId,
                actor.companyId,
                tx,
              );
              if (srv) {
                unitCost = Number(srv.estimatedCost ?? 0);
                if (unitPrice === 0) unitPrice = Number(srv.unitPrice ?? 0);
                if (!description) description = srv.name;
                if (!unit) unit = srv.unit;
              }
            }

            const totalPrice = Number((mutation.quantity * unitPrice).toFixed(2));
            const createdItem = await createServiceOrderItemRecord(
              {
                companyId: actor.companyId,
                serviceOrderId: order.id,
                itemKind: mutation.itemKind,
                productId: mutation.itemKind === "product" ? (mutation.productId ?? null) : null,
                serviceCatalogId:
                  mutation.itemKind === "service" ? (mutation.serviceCatalogId ?? null) : null,
                assetUnitId: null,
                stockLocationId,
                description,
                unit,
                quantity: mutation.quantity,
                unitPrice,
                unitCost,
                discount: 0,
                totalPrice,
                serialNumbers: mutation.serialNumbers ?? [],
                billingMode: mutation.billingMode,
                approvalStatus: mutation.requestCustomerApproval
                  ? "pending_customer"
                  : "pre_approved",
              },
              tx,
            );

            if (mutation.requestCustomerApproval && order.status === "in_progress") {
              await updateServiceOrderRecord(
                order.id,
                actor.companyId,
                { status: "awaiting_approval" },
                tx,
              );
            } else {
              await updateServiceOrderRecord(order.id, actor.companyId, {}, tx);
            }

            await createServiceOrderEventRecord(
              {
                companyId: actor.companyId,
                serviceOrderId: order.id,
                eventType: mutation.requestCustomerApproval
                  ? "quote_sent"
                  : "item_added",
                visibility: mutation.requestCustomerApproval ? "public" : "internal",
                actorUserId: actor.userId,
                message: `Item adicionado em campo: ${description} (${mutation.quantity} ${unit}).`,
                payload: { source: "mobile", itemId: createdItem.id },
              },
              tx,
            );
            entityId = createdItem.id;
            break;
          }

          case "save_report": {
            const hasNewSignature =
              Boolean(mutation.customerSignatureDataUrl) && !order.customerSignedAt;

            await updateServiceOrderRecord(
              order.id,
              actor.companyId,
              {
                ...(mutation.technicalReport !== undefined
                  ? { technicalReport: mutation.technicalReport }
                  : {}),
                ...(mutation.customerSummary !== undefined
                  ? { customerSummary: mutation.customerSummary }
                  : {}),
                ...(mutation.laborMinutes !== undefined
                  ? { laborMinutes: mutation.laborMinutes }
                  : {}),
                ...(mutation.customerSignatureDataUrl
                  ? {
                      customerSignatureDataUrl: mutation.customerSignatureDataUrl,
                      customerSignedByName:
                        mutation.customerSignedByName?.trim() || "Responsável no local",
                      customerSignedAt: order.customerSignedAt ?? safeNow,
                    }
                  : {}),
              },
              tx,
            );

            if (hasNewSignature) {
              await createServiceOrderEventRecord(
                {
                  companyId: actor.companyId,
                  serviceOrderId: order.id,
                  eventType: "signed",
                  visibility: "public",
                  actorUserId: actor.userId,
                  message: `Assinatura digital coletada em campo de ${mutation.customerSignedByName?.trim() || "Responsável no local"}.`,
                  payload: { source: "mobile" },
                },
                tx,
              );
            }
            break;
          }

          case "add_comment": {
            const event = await createServiceOrderEventRecord(
              {
                companyId: actor.companyId,
                serviceOrderId: order.id,
                eventType:
                  mutation.visibility === "public"
                    ? "comment_public"
                    : "comment_internal",
                visibility: mutation.visibility,
                actorUserId: actor.userId,
                message: mutation.message,
                payload: { source: "mobile" },
              },
              tx,
            );
            await updateServiceOrderRecord(order.id, actor.companyId, {}, tx);
            entityId = event.id;
            break;
          }

          case "register_attachment": {
            const expectedPrefix = `${R2_PREFIX.serviceOrders}/${actor.companyId}/${order.id}/`;
            if (!mutation.fileKey.startsWith(expectedPrefix)) {
              throw new Error("Chave de anexo não corresponde a esta empresa/OS.");
            }

            const created = await createServiceOrderAttachmentRecord(
              {
                companyId: actor.companyId,
                serviceOrderId: order.id,
                kind: mutation.kind,
                visibility: mutation.visibility,
                fileKey: mutation.fileKey,
                fileName: mutation.fileName,
                mimeType: mutation.mimeType,
                fileSize: mutation.fileSize,
                caption: mutation.caption ?? null,
                uploadedByUserId: actor.userId,
              },
              tx,
            );
            await createServiceOrderEventRecord(
              {
                companyId: actor.companyId,
                serviceOrderId: order.id,
                eventType:
                  mutation.visibility === "public"
                    ? "comment_public"
                    : "comment_internal",
                visibility: mutation.visibility,
                actorUserId: actor.userId,
                message: `Evidência anexada em campo: ${mutation.caption || mutation.fileName}.`,
                payload: { source: "mobile", attachmentId: created.id },
              },
              tx,
            );
            await updateServiceOrderRecord(order.id, actor.companyId, {}, tx);
            entityId = created.id;
            break;
          }
        }

        await recordMobileSyncMutation(
          {
            companyId: actor.companyId,
            userId: actor.userId,
            clientMutationId: mutation.clientMutationId,
            mutationType: mutation.type,
            entityId,
          },
          tx,
        );

        return entityId;
      });

      results.push({
        clientMutationId: mutation.clientMutationId,
        status: "applied",
        serverEntityId: appliedEntityId,
      });
    } catch (error) {
      results.push({
        clientMutationId: mutation.clientMutationId,
        status: "error",
        error:
          error instanceof Error ? error.message : "Erro ao aplicar mutação mobile.",
      });
    }
  }

  return results;
}
