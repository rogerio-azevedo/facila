"use server";

import { revalidatePath } from "next/cache";

import {
  logCrmProposalWhatsappSendSchema,
  sendCrmProposalEmailSchema,
} from "@/schemas/crm-proposal-communications";
import { auth } from "@/server/auth";
import {
  logProposalWhatsappSendService,
  sendProposalEmailService,
} from "@/server/crm/proposal-email-service";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getCrmProposalByIdInternal } from "@/server/dal/crm-proposals";
import { can } from "@/server/policies";

export async function sendCrmProposalEmailAction(input: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const parsed = sendCrmProposalEmailSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Revise os dados de envio do e-mail.",
    };
  }

  const session = await auth();
  const res = await sendProposalEmailService(ctx, parsed.data, {
    name: session?.user?.name ?? null,
    email: session?.user?.email ?? null,
  });

  if (res.success) {
    const prop = await getCrmProposalByIdInternal(ctx.companyId, parsed.data.proposalId);
    revalidatePath("/crm");
    revalidatePath("/crm/proposals");
    revalidatePath(`/crm/proposals/${parsed.data.proposalId}`);
    if (prop) revalidatePath(`/crm/opportunities/${prop.opportunityId}`);
  }
  return res;
}

export async function logCrmProposalWhatsappSendAction(input: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const parsed = logCrmProposalWhatsappSendSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Revise os dados de envio por WhatsApp.",
    };
  }

  const session = await auth();
  const res = await logProposalWhatsappSendService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );

  if (res.success) {
    const prop = await getCrmProposalByIdInternal(ctx.companyId, parsed.data.proposalId);
    revalidatePath("/crm");
    revalidatePath("/crm/proposals");
    revalidatePath(`/crm/proposals/${parsed.data.proposalId}`);
    if (prop) revalidatePath(`/crm/opportunities/${prop.opportunityId}`);
  }
  return res;
}
