import "server-only";

import crypto from "node:crypto";
import { eq } from "drizzle-orm";

import {
  computeProposalTotals,
  formatProposalCode,
  isProposalExpired,
} from "@/lib/crm-helpers";
import type { CrmProposalItemInput } from "@/schemas/crm-proposal-items";
import type { CrmProposalInput } from "@/schemas/crm-proposals";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import {
  getCrmOpportunityByIdInternal,
  updateCrmOpportunityVersionedInternal,
} from "@/server/dal/crm-opportunities";
import {
  createCrmProposalItemsBatchInternal,
  listCrmProposalItemsInternal,
  type CrmProposalItemRecord,
} from "@/server/dal/crm-proposal-items";
import {
  allocateNextProposalNumberInternal,
  createCrmProposalInternal,
  getCrmProposalByPublicTokenInternal,
  recordCrmProposalViewInternal,
  supersedePreviousProposalsInternal,
  updateCrmProposalInternal,
  type CrmProposalRecord,
} from "@/server/dal/crm-proposals";
import { db } from "@/server/db";
import { companies } from "@/server/db/schema";
import { can } from "@/server/policies";

function parseYmdDate(ymd: string | null | undefined): Date | null {
  if (!ymd?.trim()) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

export async function createProposalService(
  ctx: CompanyContext,
  input: {
    proposal: CrmProposalInput;
    items: CrmProposalItemInput[];
    markAsSent?: boolean;
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; proposal: CrmProposalRecord; publicUrl: string }
  | { success: false; error: string }
> {
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  return db.transaction(async (tx) => {
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, input.proposal.opportunityId, tx);
    if (!opp) {
      return { success: false, error: "Negociação não encontrada." };
    }
    if (!can(ctx, "crm:manage-team") && opp.ownerUserId && opp.ownerUserId !== ctx.userId) {
      return { success: false, error: "Sem permissão para criar proposta nesta negociação." };
    }

    const totals = computeProposalTotals({
      items: input.items.map((item) => ({
        billingKind: item.billingKind,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount,
      })),
      globalDiscount: input.proposal.discountAmount,
    });

    const { proposalNumber, versionNumber } = await allocateNextProposalNumberInternal(
      ctx.companyId,
      opp.id,
      tx,
    );
    const code = formatProposalCode(proposalNumber, versionNumber);
    const publicToken = crypto.randomBytes(24).toString("hex");

    const defaultValidDate = new Date();
    defaultValidDate.setDate(defaultValidDate.getDate() + bundle.settings.proposalValidDaysDefault);

    const validUntil = parseYmdDate(input.proposal.validUntil) ?? defaultValidDate;
    const now = new Date();

    const created = await createCrmProposalInternal(
      ctx.companyId,
      {
        opportunityId: opp.id,
        proposalNumber,
        versionNumber,
        code,
        title: input.proposal.title,
        status: input.markAsSent ? "sent" : "draft",
        publicToken,
        validUntil,
        oneTimeSubtotal: totals.oneTimeSubtotal,
        mrrSubtotal: totals.mrrSubtotal,
        discountAmount: totals.discountAmount,
        totalOneTimeAmount: totals.totalOneTimeAmount,
        totalMrrAmount: totals.totalMrrAmount,
        paymentMethod: input.proposal.paymentMethod,
        installmentsCount: input.proposal.installmentsCount,
        paymentTerms: input.proposal.paymentTerms ?? bundle.settings.proposalTermsDefault ?? null,
        notes: input.proposal.notes ?? null,
        sentAt: input.markAsSent ? now : null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    await createCrmProposalItemsBatchInternal(
      ctx.companyId,
      input.items.map((item, idx) => ({
        proposalId: created.id,
        lineNumber: idx + 1,
        itemKind: item.itemKind,
        billingKind: item.billingKind,
        productId: item.productId ?? null,
        serviceCatalogId: item.serviceCatalogId ?? null,
        skuOrCode: item.skuOrCode ?? null,
        description: item.description,
        unit: item.unit,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.unitPrice.toFixed(4),
        discount: item.discount.toFixed(2),
        totalPrice: totals.itemTotals[idx]!,
        billingCycle: item.billingKind === "recurring" ? (item.billingCycle ?? "monthly") : null,
      })),
      tx,
    );

    await supersedePreviousProposalsInternal(ctx.companyId, opp.id, created.id, tx);

    // Sincroniza valores estimados da oportunidade com os valores reais da proposta
    await updateCrmOpportunityVersionedInternal(
      ctx.companyId,
      opp.id,
      opp.version,
      {
        estimatedOneTimeAmount:
          Number(totals.totalOneTimeAmount) > 0 ? totals.totalOneTimeAmount : null,
        estimatedMrrAmount: Number(totals.totalMrrAmount) > 0 ? totals.totalMrrAmount : null,
      },
      tx,
    );

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "proposal_created",
        summary: `Proposta ${code} criada (${input.items.length} item(ns)).`,
        metadata: {
          proposalId: created.id,
          code,
          totalOneTimeAmount: totals.totalOneTimeAmount,
          totalMrrAmount: totals.totalMrrAmount,
        },
      },
      tx,
    );

    return {
      success: true,
      proposal: created,
      publicUrl: `/proposta/${created.publicToken}`,
    };
  });
}

export type LoadedPublicProposal = {
  proposal: CrmProposalRecord;
  items: CrmProposalItemRecord[];
  isExpired: boolean;
  company: {
    name: string;
    legalName: string | null;
    document: string | null;
    email: string | null;
    phone: string | null;
    logoUrl: string | null;
  };
  customer: {
    name: string;
    tradeName: string | null;
  };
  opportunityTitle: string;
};

export async function loadPublicProposalByToken(
  token: string,
  options?: { recordView?: boolean },
): Promise<LoadedPublicProposal | null> {
  if (!token || token.length < 16) return null;

  const proposal = await getCrmProposalByPublicTokenInternal(token);
  if (!proposal) return null;

  const [items, company, opp] = await Promise.all([
    listCrmProposalItemsInternal(proposal.companyId, proposal.id),
    db.query.companies.findFirst({
      where: eq(companies.id, proposal.companyId),
      columns: {
        name: true,
        legalName: true,
        document: true,
        email: true,
        phone: true,
        logoUrl: true,
      },
    }),
    getCrmOpportunityByIdInternal(proposal.companyId, proposal.opportunityId),
  ]);

  if (!company || !opp) return null;

  const account = await getCrmAccountByIdInternal(proposal.companyId, opp.accountId);
  if (!account) return null;

  const expired =
    proposal.status === "expired" ||
    (proposal.status !== "accepted" &&
      proposal.status !== "superseded" &&
      isProposalExpired(proposal.validUntil));

  let effectiveProposal = proposal;

  if (
    options?.recordView &&
    !expired &&
    proposal.status !== "superseded" &&
    proposal.status !== "accepted" &&
    proposal.status !== "rejected"
  ) {
    const isFirstView = !proposal.firstViewedAt;
    const updated = await recordCrmProposalViewInternal(proposal.id);
    if (updated) {
      effectiveProposal = updated;
      if (isFirstView) {
        await appendCrmEventInternal(proposal.companyId, {
          accountId: opp.accountId,
          opportunityId: opp.id,
          actorLabel: "Cliente (Link Mágico)",
          eventType: "proposal_viewed",
          idempotencyKey: `proposal-first-view:${proposal.id}`,
          summary: `Cliente visualizou a proposta ${proposal.code} pela primeira vez.`,
          metadata: { proposalId: proposal.id, code: proposal.code },
        });
      }
    }
  }

  return {
    proposal: effectiveProposal,
    items,
    isExpired: expired,
    company,
    customer: {
      name: account.name,
      tradeName: account.tradeName,
    },
    opportunityTitle: opp.title,
  };
}

export async function acceptPublicProposalService(input: {
  token: string;
  acceptedByName: string;
  acceptedByDocument?: string | null;
  ipAddress?: string | null;
}): Promise<{ success: true; alreadyAccepted: boolean } | { success: false; error: string }> {
  return db.transaction(async (tx) => {
    const proposal = await getCrmProposalByPublicTokenInternal(input.token, tx);
    if (!proposal) {
      return { success: false, error: "Proposta não encontrada." };
    }
    if (proposal.status === "accepted") {
      return { success: true, alreadyAccepted: true };
    }
    if (proposal.status === "superseded") {
      return {
        success: false,
        error: "Esta versão da proposta foi substituída por uma versão mais recente.",
      };
    }
    if (proposal.status === "expired" || isProposalExpired(proposal.validUntil)) {
      return {
        success: false,
        error: "O prazo de validade desta proposta expirou. Solicite uma atualização ao vendedor.",
      };
    }

    const opp = await getCrmOpportunityByIdInternal(proposal.companyId, proposal.opportunityId, tx);
    const now = new Date();

    await updateCrmProposalInternal(
      proposal.companyId,
      proposal.id,
      {
        status: "accepted",
        acceptedAt: now,
        acceptedByName: input.acceptedByName.trim(),
        acceptedByDocument: input.acceptedByDocument?.replace(/\D/g, "") || null,
        acceptedByIp: input.ipAddress ?? null,
      },
      tx,
    );

    if (opp) {
      await appendCrmEventInternal(
        proposal.companyId,
        {
          accountId: opp.accountId,
          opportunityId: opp.id,
          actorLabel: input.acceptedByName.trim(),
          eventType: "proposal_accepted",
          idempotencyKey: `proposal-accepted:${proposal.id}`,
          summary: `Proposta ${proposal.code} APROVADA digitalmente por ${input.acceptedByName.trim()}.`,
          metadata: {
            proposalId: proposal.id,
            code: proposal.code,
            acceptedAt: now.toISOString(),
          },
        },
        tx,
      );
    }

    return { success: true, alreadyAccepted: false };
  });
}

export async function rejectPublicProposalService(input: {
  token: string;
  reason: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  return db.transaction(async (tx) => {
    const proposal = await getCrmProposalByPublicTokenInternal(input.token, tx);
    if (!proposal) {
      return { success: false, error: "Proposta não encontrada." };
    }
    if (proposal.status === "accepted") {
      return { success: false, error: "Esta proposta já foi aprovada." };
    }
    if (proposal.status === "superseded") {
      return { success: false, error: "Esta versão foi substituída por uma mais recente." };
    }

    const opp = await getCrmOpportunityByIdInternal(proposal.companyId, proposal.opportunityId, tx);
    const now = new Date();

    await updateCrmProposalInternal(
      proposal.companyId,
      proposal.id,
      {
        status: "rejected",
        rejectedAt: now,
        rejectionReason: input.reason.trim(),
      },
      tx,
    );

    if (opp) {
      await appendCrmEventInternal(
        proposal.companyId,
        {
          accountId: opp.accountId,
          opportunityId: opp.id,
          actorLabel: "Cliente (Link Mágico)",
          eventType: "proposal_rejected",
          summary: `Cliente solicitou ajuste/recusou a proposta ${proposal.code}: ${input.reason.trim().slice(0, 200)}`,
          metadata: { proposalId: proposal.id, code: proposal.code },
        },
        tx,
      );
    }

    return { success: true };
  });
}
