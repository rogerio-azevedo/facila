"use server";

import { revalidatePath } from "next/cache";

import { crmOpportunityLinkSchema } from "@/schemas/crm-opportunity-links";
import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import {
  createDraftSalesOrderFromCrmService,
  createServiceOrderFromCrmService,
} from "@/server/crm/erp-handoff-service";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { createCrmOpportunityLinkInternal } from "@/server/dal/crm-opportunity-links";
import { can } from "@/server/policies";

export async function createServiceOrderFromCrmAction(input: {
  opportunityId: string;
  proposalId?: string | null;
  title: string;
  description?: string | null;
  priority?: "low" | "normal" | "high" | "urgent";
}) {
  const ctx = await requireCompanyContext();
  const session = await auth();
  const res = await createServiceOrderFromCrmService(
    ctx,
    input,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${input.opportunityId}`);
    revalidatePath("/service-orders");
  }
  return res;
}

export async function createDraftSalesOrderFromCrmAction(input: {
  opportunityId: string;
  proposalId: string;
}) {
  const ctx = await requireCompanyContext();
  const session = await auth();
  const res = await createDraftSalesOrderFromCrmService(
    ctx,
    input,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${input.opportunityId}`);
    revalidatePath("/sales");
  }
  return res;
}

export async function linkErpDocumentToOpportunityAction(
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmOpportunityLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos para vincular documento." };
  }

  await createCrmOpportunityLinkInternal(ctx.companyId, {
    opportunityId: parsed.data.opportunityId,
    targetType: parsed.data.targetType,
    targetId: parsed.data.targetId,
    proposalId: parsed.data.proposalId ?? null,
    createdByUserId: ctx.userId,
  });

  revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
  return { success: true };
}
