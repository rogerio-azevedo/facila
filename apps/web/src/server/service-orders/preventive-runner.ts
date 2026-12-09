import "server-only";

import {
  computeNextPreventiveRunDate,
  formatUtcDateToYmd,
  isPreventivePlanDue,
  PREVENTIVE_FREQUENCY_LABELS,
  toUtcDateOnly,
} from "@/lib/preventive-schedule";
import { formatServiceOrderCode } from "@/lib/service-orders-helpers";
import { getPrimaryAddressForClientInternal } from "@/server/dal/addresses";
import { getChecklistTemplateByIdInternal } from "@/server/dal/checklist-templates";
import {
  listActiveContractServicePlansInternal,
  markContractServicePlanExecutedInternal,
} from "@/server/dal/contract-service-plans";
import { getContractByIdInternal } from "@/server/dal/contracts";
import { createServiceOrderChecklistRecord } from "@/server/dal/service-order-checklists";
import { createServiceOrderEventRecord } from "@/server/dal/service-order-events";
import { allocateNextServiceOrderNumber } from "@/server/dal/service-order-sequences";
import { getServiceOrderTypeByIdInternal } from "@/server/dal/service-order-types";
import { createServiceOrderRecord } from "@/server/dal/service-orders";
import { db } from "@/server/db";

export type PreventiveRunnerSummary = {
  evaluatedPlans: number;
  generatedCount: number;
  skippedInactiveContracts: number;
  generatedOrders: Array<{ planId: string; orderId: string; code: string }>;
};

export async function runDuePreventivePlans(options?: {
  companyId?: string;
  todayUtc?: Date;
}): Promise<PreventiveRunnerSummary> {
  const todayUtc = toUtcDateOnly(options?.todayUtc ?? new Date());
  const plans = await listActiveContractServicePlansInternal(options?.companyId);

  const summary: PreventiveRunnerSummary = {
    evaluatedPlans: plans.length,
    generatedCount: 0,
    skippedInactiveContracts: 0,
    generatedOrders: [],
  };

  for (const plan of plans) {
    const due = isPreventivePlanDue({
      active: plan.active,
      nextRunDate: plan.nextRunDate,
      lastRunDate: plan.lastRunDate,
      leadDays: plan.leadDays,
      todayUtc,
    });
    if (!due) continue;

    const contract = await getContractByIdInternal(plan.contractId, plan.companyId);
    if (!contract || contract.status !== "active") {
      summary.skippedInactiveContracts += 1;
      continue;
    }

    const [osType, primaryAddress] = await Promise.all([
      plan.typeId
        ? getServiceOrderTypeByIdInternal(plan.typeId, plan.companyId)
        : Promise.resolve(undefined),
      getPrimaryAddressForClientInternal(contract.clientId, plan.companyId),
    ]);

    const checklistTemplateId =
      plan.checklistTemplateId ?? osType?.defaultChecklistTemplateId ?? null;
    const checklistTemplate = checklistTemplateId
      ? await getChecklistTemplateByIdInternal(checklistTemplateId, plan.companyId)
      : undefined;

    const runDateUtc = toUtcDateOnly(plan.nextRunDate);
    const scheduledStartAt = new Date(runDateUtc.getTime() + 12 * 3_600_000); // 09:00 BRT (12:00 UTC)
    const durationMinutes = osType?.defaultDurationMinutes ?? 60;
    const scheduledEndAt = new Date(scheduledStartAt.getTime() + durationMinutes * 60_000);
    const slaResponseHours = osType?.defaultSlaResponseHours ?? 24;
    const slaResolutionHours = osType?.defaultSlaResolutionHours ?? 72;

    const nextCycleDate = computeNextPreventiveRunDate(
      runDateUtc,
      plan.frequency,
      plan.dayOfMonth,
    );

    const created = await db.transaction(async (tx) => {
      const orderNumber = await allocateNextServiceOrderNumber(plan.companyId, tx);
      const code = formatServiceOrderCode(orderNumber);

      const order = await createServiceOrderRecord(
        {
          companyId: plan.companyId,
          orderNumber,
          code,
          title: `${plan.name} — ${contract.name}`,
          description:
            plan.notes ||
            `Manutenção preventiva recorrente (${PREVENTIVE_FREQUENCY_LABELS[plan.frequency]}) gerada automaticamente para ${formatUtcDateToYmd(runDateUtc)}.`,
          clientId: contract.clientId,
          addressId: primaryAddress?.id ?? null,
          contractId: contract.id,
          primaryAssetUnitId: null,
          typeId: plan.typeId ?? null,
          assignedTechnicianId: plan.defaultTechnicianId ?? null,
          status: plan.defaultTechnicianId ? "scheduled" : "open",
          priority: "normal",
          origin: "recurring_contract",
          externalRef: `PLAN:${plan.id}:${formatUtcDateToYmd(runDateUtc)}`,
          slaResponseDueAt: new Date(
            scheduledStartAt.getTime() + slaResponseHours * 3_600_000,
          ),
          slaResolutionDueAt: new Date(
            scheduledStartAt.getTime() + slaResolutionHours * 3_600_000,
          ),
          scheduledStartAt,
          scheduledEndAt,
          estimatedDurationMinutes: durationMinutes,
          internalNotes: `Gerada automaticamente pelo plano preventivo "${plan.name}".`,
          reworkOfServiceOrderId: null,
          createdByUserId: null,
        },
        tx,
      );

      if (checklistTemplate) {
        await createServiceOrderChecklistRecord(
          {
            companyId: plan.companyId,
            serviceOrderId: order.id,
            templateId: checklistTemplate.id,
            title: checklistTemplate.name,
            items: checklistTemplate.itemsSchema.map((item) => ({
              ...item,
              status: "pending",
              value: null,
              note: null,
              answeredAt: null,
            })),
          },
          tx,
        );
      }

      await createServiceOrderEventRecord(
        {
          companyId: plan.companyId,
          serviceOrderId: order.id,
          eventType: "status_change",
          visibility: "public",
          actorLabel: "Automação de Preventivas",
          message: `OS preventiva ${code} agendada automaticamente (${PREVENTIVE_FREQUENCY_LABELS[plan.frequency]}).`,
          payload: { planId: plan.id, runDate: formatUtcDateToYmd(runDateUtc) },
        },
        tx,
      );

      await markContractServicePlanExecutedInternal(
        plan.id,
        plan.companyId,
        {
          lastRunDate: runDateUtc,
          nextRunDate: nextCycleDate,
          lastGeneratedOrderId: order.id,
        },
        tx,
      );

      return order;
    });

    summary.generatedCount += 1;
    summary.generatedOrders.push({
      planId: plan.id,
      orderId: created.id,
      code: created.code,
    });
  }

  return summary;
}
