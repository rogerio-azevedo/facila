"use server";

import { revalidatePath } from "next/cache";

import {
  crmCreateDraftSalesOrderFromCrmSchema,
  crmCreateServiceOrderFromCrmSchema,
  crmOpportunityLinkSchema,
} from "@/schemas/crm-opportunity-links";
import { auth } from "@/server/auth";
import {
  createDraftSalesOrderFromCrmService,
  createServiceOrderFromCrmService,
  linkErpDocumentToOpportunityService,
} from "@/server/crm/erp-handoff-service";
import { requireCompanyContext } from "@/server/dal/context";

export async function createServiceOrderFromCrmAction(input: {
  opportunityId: string;
  proposalId?: string | null;
  title: string;
  description?: string | null;
  priority?: "low" | "normal" | "high" | "urgent";
}) {
  const ctx = await requireCompanyContext();
  const parsed = crmCreateServiceOrderFromCrmSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para abertura de OS.",
    };
  }
  const session = await auth();
  const res = await createServiceOrderFromCrmService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath("/service-orders");
  }
  return res;
}

export async function createDraftSalesOrderFromCrmAction(input: {
  opportunityId: string;
  proposalId: string;
}) {
  const ctx = await requireCompanyContext();
  const parsed = crmCreateDraftSalesOrderFromCrmSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para geração do pedido.",
    };
  }
  const session = await auth();
  const res = await createDraftSalesOrderFromCrmService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath("/sales");
  }
  return res;
}

export async function linkErpDocumentToOpportunityAction(
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();

  const parsed = crmOpportunityLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos para vincular documento." };
  }

  const res = await linkErpDocumentToOpportunityService(ctx, parsed.data);
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
  }
  return res;
}
