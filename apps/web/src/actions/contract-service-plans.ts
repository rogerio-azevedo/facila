"use server";

import { revalidatePath } from "next/cache";

import { contractServicePlanCreateSchema } from "@/schemas/contract-service-plans";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  createContractServicePlan,
  deleteContractServicePlan,
  toggleContractServicePlanActive,
} from "@/server/dal/contract-service-plans";
import { getContractById } from "@/server/dal/contracts";
import { can } from "@/server/policies";
import { runDuePreventivePlans } from "@/server/service-orders/preventive-runner";

export type PreventivePlanActionState = {
  success?: boolean;
  error?: string;
  message?: string;
};

export async function createContractServicePlanAction(
  input: unknown,
): Promise<PreventivePlanActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const parsed = contractServicePlanCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Dados do plano preventivo inválidos.",
    };
  }

  const contract = await getContractById(parsed.data.contractId);
  if (!contract) {
    return { error: "Contrato não encontrado." };
  }

  await createContractServicePlan(parsed.data);
  revalidatePath("/service-orders/preventive");
  return { success: true, message: "Plano de manutenção preventiva criado!" };
}

export async function toggleContractServicePlanAction(
  planId: string,
  active: boolean,
): Promise<PreventivePlanActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const updated = await toggleContractServicePlanActive(planId, active);
  if (!updated) {
    return { error: "Plano preventivo não encontrado." };
  }

  revalidatePath("/service-orders/preventive");
  return {
    success: true,
    message: active ? "Plano ativado." : "Plano pausado.",
  };
}

export async function deleteContractServicePlanAction(
  planId: string,
): Promise<PreventivePlanActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  await deleteContractServicePlan(planId);
  revalidatePath("/service-orders/preventive");
  return { success: true, message: "Plano preventivo removido." };
}

export async function runDuePreventivePlansNowAction(): Promise<PreventivePlanActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const summary = await runDuePreventivePlans({ companyId: ctx.companyId });
  revalidatePath("/service-orders");
  revalidatePath("/service-orders/preventive");
  revalidatePath("/field");

  return {
    success: true,
    message:
      summary.generatedCount > 0
        ? `${summary.generatedCount} OS preventiva(s) gerada(s): ${summary.generatedOrders.map((o) => o.code).join(", ")}.`
        : "Nenhuma preventiva dentro da janela de geração hoje.",
  };
}
