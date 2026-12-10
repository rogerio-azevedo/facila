"use server";

import { revalidatePath } from "next/cache";

import { crmProposalItemsArraySchema } from "@/schemas/crm-proposal-items";
import { crmProposalSchema } from "@/schemas/crm-proposals";
import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { createProposalService } from "@/server/crm/proposals-service";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { getCrmOpportunityByIdInternal } from "@/server/dal/crm-opportunities";
import { getCrmProposalByIdInternal, updateCrmProposalInternal } from "@/server/dal/crm-proposals";
import { can } from "@/server/policies";

export async function createCrmProposalAction(input: {
  proposal: unknown;
  items: unknown;
  markAsSent?: boolean;
}) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const propParsed = crmProposalSchema.safeParse(input.proposal);
  const itemsParsed = crmProposalItemsArraySchema.safeParse(input.items);

  if (!propParsed.success || !itemsParsed.success) {
    return {
      success: false as const,
      error:
        (!propParsed.success && propParsed.error.issues[0]?.message) ||
        (!itemsParsed.success && itemsParsed.error.issues[0]?.message) ||
        "Revise os dados e itens da proposta.",
    };
  }

  const session = await auth();
  const res = await createProposalService(
    ctx,
    {
      proposal: propParsed.data,
      items: itemsParsed.data,
      markAsSent: input.markAsSent,
    },
    session?.user?.name ?? session?.user?.email ?? null,
  );

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath(`/crm/opportunities/${propParsed.data.opportunityId}`);
  }
  return res;
}

export async function markCrmProposalSentAction(
  proposalId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const proposal = await getCrmProposalByIdInternal(ctx.companyId, proposalId);
  if (!proposal) return { success: false, error: "Proposta não encontrada." };
  const opp = await getCrmOpportunityByIdInternal(ctx.companyId, proposal.opportunityId);
  if (!opp || !canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
    return { success: false, error: "Sem permissão para atualizar esta proposta." };
  }

  if (proposal.status === "draft") {
    const session = await auth();
    await updateCrmProposalInternal(ctx.companyId, proposal.id, {
      status: "sent",
      sentAt: new Date(),
    });
    await appendCrmEventInternal(ctx.companyId, {
      opportunityId: proposal.opportunityId,
      actorUserId: ctx.userId,
      actorLabel: session?.user?.name ?? session?.user?.email ?? null,
      eventType: "proposal_sent",
      summary: `Proposta ${proposal.code} marcada como enviada ao cliente.`,
    });
  }

  revalidatePath(`/crm/opportunities/${proposal.opportunityId}`);
  return { success: true };
}
