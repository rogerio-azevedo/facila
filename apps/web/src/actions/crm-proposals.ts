"use server";

import { revalidatePath } from "next/cache";

import { crmProposalItemsArraySchema } from "@/schemas/crm-proposal-items";
import { crmProposalSchema, crmProposalStandaloneDraftSchema } from "@/schemas/crm-proposals";
import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { maybeAdvanceOpportunityOnProposalSentInternal } from "@/server/crm/proposal-email-service";
import {
  createProposalService,
  createStandaloneProposalService,
  duplicateProposalAsRevisionService,
  updateDraftProposalService,
  type StandaloneProposalTarget,
} from "@/server/crm/proposals-service";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { getCrmOpportunityByIdInternal } from "@/server/dal/crm-opportunities";
import {
  getCrmProposalByIdInternal,
  supersedePreviousProposalsInternal,
  updateCrmProposalInternal,
} from "@/server/dal/crm-proposals";
import { db } from "@/server/db";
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
        "Revise os dados e itens da proposta / orçamento.",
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
    revalidatePath("/crm/proposals");
    revalidatePath(`/crm/opportunities/${propParsed.data.opportunityId}`);
  }
  return res;
}

export async function createStandaloneCrmProposalAction(input: {
  target: StandaloneProposalTarget;
  proposal: unknown;
  items: unknown;
  markAsSent?: boolean;
}) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const propParsed = crmProposalStandaloneDraftSchema.safeParse(input.proposal);
  const itemsParsed = crmProposalItemsArraySchema.safeParse(input.items);

  if (!propParsed.success || !itemsParsed.success) {
    return {
      success: false as const,
      error:
        (!propParsed.success && propParsed.error.issues[0]?.message) ||
        (!itemsParsed.success && itemsParsed.error.issues[0]?.message) ||
        "Revise os dados e itens da proposta / orçamento.",
    };
  }

  const session = await auth();
  const res = await createStandaloneProposalService(
    ctx,
    {
      target: input.target,
      proposal: propParsed.data,
      items: itemsParsed.data,
      markAsSent: input.markAsSent,
    },
    session?.user?.name ?? session?.user?.email ?? null,
  );

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath("/crm/proposals");
    revalidatePath(`/crm/opportunities/${res.opportunityId}`);
  }
  return res;
}

export async function updateDraftCrmProposalAction(input: {
  proposalId: string;
  proposal: unknown;
  items: unknown;
  markAsSent?: boolean;
}) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const propParsed = crmProposalStandaloneDraftSchema.safeParse(input.proposal);
  const itemsParsed = crmProposalItemsArraySchema.safeParse(input.items);

  if (!propParsed.success || !itemsParsed.success) {
    return {
      success: false as const,
      error:
        (!propParsed.success && propParsed.error.issues[0]?.message) ||
        (!itemsParsed.success && itemsParsed.error.issues[0]?.message) ||
        "Revise os dados e itens da proposta / orçamento.",
    };
  }

  const session = await auth();
  const res = await updateDraftProposalService(
    ctx,
    {
      proposalId: input.proposalId,
      proposal: propParsed.data,
      items: itemsParsed.data,
      markAsSent: input.markAsSent,
    },
    session?.user?.name ?? session?.user?.email ?? null,
  );

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath("/crm/proposals");
    revalidatePath(`/crm/proposals/${res.proposal.id}`);
    revalidatePath(`/crm/opportunities/${res.proposal.opportunityId}`);
  }
  return res;
}

export async function duplicateCrmProposalRevisionAction(proposalId: string) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const session = await auth();
  const res = await duplicateProposalAsRevisionService(
    ctx,
    proposalId,
    session?.user?.name ?? session?.user?.email ?? null,
  );

  if (res.success) {
    revalidatePath("/crm");
    revalidatePath("/crm/proposals");
    revalidatePath(`/crm/proposals/${proposalId}`);
    revalidatePath(`/crm/opportunities/${res.opportunityId}`);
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
  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  const proposal = await getCrmProposalByIdInternal(ctx.companyId, proposalId);
  if (!proposal) return { success: false, error: "Proposta não encontrada." };
  const opp = await getCrmOpportunityByIdInternal(ctx.companyId, proposal.opportunityId);
  if (!opp || !canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
    return { success: false, error: "Sem permissão para atualizar esta proposta." };
  }

  if (proposal.status === "draft") {
    const session = await auth();
    const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
    await db.transaction(async (tx) => {
      await updateCrmProposalInternal(
        ctx.companyId,
        proposal.id,
        { status: "sent", sentAt: new Date() },
        tx,
      );
      await supersedePreviousProposalsInternal(
        ctx.companyId,
        proposal.opportunityId,
        proposal.id,
        tx,
        ["draft", "sent", "viewed"],
      );
      await appendCrmEventInternal(
        ctx.companyId,
        {
          accountId: opp.accountId,
          opportunityId: proposal.opportunityId,
          actorUserId: ctx.userId,
          actorLabel,
          eventType: "proposal_sent",
          summary: `Proposta ${proposal.code} marcada como enviada ao cliente.`,
        },
        tx,
      );
      if (bundle.settings.autoMoveStageOnProposalSent) {
        await maybeAdvanceOpportunityOnProposalSentInternal(
          ctx.companyId,
          proposal.opportunityId,
          ctx.userId,
          actorLabel,
          tx,
        );
      }
    });
  }

  revalidatePath("/crm");
  revalidatePath("/crm/proposals");
  revalidatePath(`/crm/proposals/${proposal.id}`);
  revalidatePath(`/crm/opportunities/${proposal.opportunityId}`);
  return { success: true };
}
