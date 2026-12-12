import "server-only";

import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";

import {
  computeProposalTotals,
  formatProposalCode,
  isProposalExpired,
} from "@/lib/crm-helpers";
import type { CrmProposalItemInput } from "@/schemas/crm-proposal-items";
import type {
  CrmProposalInput,
  CrmProposalStandaloneDraftInput,
} from "@/schemas/crm-proposals";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import {
  maybeAdvanceOpportunityOnProposalSentInternal,
  notifyProposalOwnerEventInternal,
} from "@/server/crm/proposal-email-service";
import { getClientByIdInternal } from "@/server/dal/clients";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import {
  createCrmAccountInternal,
  findCrmAccountByClientIdInternal,
  getCrmAccountByIdInternal,
} from "@/server/dal/crm-accounts";
import { createCrmContactInternal } from "@/server/dal/crm-contacts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import {
  createCrmOpportunityInternal,
  getCrmOpportunityByIdInternal,
  updateCrmOpportunityVersionedInternal,
} from "@/server/dal/crm-opportunities";
import { listCrmPipelineStagesInternal } from "@/server/dal/crm-pipeline-stages";
import {
  createCrmProposalItemsBatchInternal,
  deleteCrmProposalItemsByProposalIdInternal,
  listCrmProposalItemsInternal,
  type CrmProposalItemRecord,
} from "@/server/dal/crm-proposal-items";
import {
  allocateNextProposalNumberInternal,
  createCrmProposalInternal,
  getCrmProposalByIdInternal,
  getCrmProposalByPublicTokenInternal,
  recordCrmProposalViewInternal,
  supersedePreviousProposalsInternal,
  updateCrmProposalInternal,
  type CrmProposalRecord,
} from "@/server/dal/crm-proposals";
import { getUserById } from "@/server/dal/users";
import { db, type DbTransaction } from "@/server/db";
import { companies, products } from "@/server/db/schema";
import { can } from "@/server/policies";

function parseYmdDate(ymd: string | null | undefined): Date | null {
  if (!ymd?.trim()) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

function inferSaleTypeFromItems(
  items: Array<{ itemKind: "product" | "service" | "custom"; billingKind: "one_time" | "recurring" }>,
): "product" | "one_time_service" | "recurring_service" | "mixed" {
  const hasProd = items.some((i) => i.itemKind === "product" && i.billingKind === "one_time");
  const hasOneTimeSvc = items.some((i) => i.itemKind !== "product" && i.billingKind === "one_time");
  const hasRec = items.some((i) => i.billingKind === "recurring");
  const count = Number(hasProd) + Number(hasOneTimeSvc) + Number(hasRec);
  if (count > 1) return "mixed";
  if (hasRec) return "recurring_service";
  if (hasOneTimeSvc) return "one_time_service";
  return "product";
}

async function resolveProductCostMapInternal(
  companyId: string,
  items: CrmProposalItemInput[],
  tx: DbTransaction,
): Promise<Map<string, string | null>> {
  const productIds = [
    ...new Set(items.map((i) => i.productId).filter((id): id is string => Boolean(id))),
  ];
  if (productIds.length === 0) return new Map();
  const rows = await tx
    .select({ id: products.id, costPrice: products.costPrice })
    .from(products)
    .where(and(eq(products.companyId, companyId), inArray(products.id, productIds)));
  return new Map(rows.map((r) => [r.id, r.costPrice] as const));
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
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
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
      mrrDiscount: input.proposal.mrrDiscountAmount,
      freightAmount: input.proposal.freightAmount,
    });

    const [{ proposalNumber, versionNumber }, costMap] = await Promise.all([
      allocateNextProposalNumberInternal(ctx.companyId, opp.id, tx),
      resolveProductCostMapInternal(ctx.companyId, input.items, tx),
    ]);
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
        parentProposalId: input.proposal.parentProposalId ?? null,
        proposalNumber,
        versionNumber,
        code,
        title: input.proposal.title,
        status: input.markAsSent ? "sent" : "draft",
        publicToken,
        validUntil,
        oneTimeSubtotal: totals.oneTimeSubtotal,
        mrrSubtotal: totals.mrrSubtotal,
        freightAmount: totals.freightAmount,
        discountAmount: totals.discountAmount,
        mrrDiscountAmount: totals.mrrDiscountAmount,
        totalOneTimeAmount: totals.totalOneTimeAmount,
        totalMrrAmount: totals.totalMrrAmount,
        paymentMethod: input.proposal.paymentMethod,
        installmentsCount: input.proposal.installmentsCount,
        paymentTerms: input.proposal.paymentTerms ?? bundle.settings.proposalTermsDefault ?? null,
        scopeSummary: input.proposal.scopeSummary ?? null,
        deliveryTerms: input.proposal.deliveryTerms ?? null,
        warrantyTerms: input.proposal.warrantyTerms ?? null,
        notes: input.proposal.notes ?? null,
        internalNotes: input.proposal.internalNotes ?? null,
        sentAt: input.markAsSent ? now : null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    await createCrmProposalItemsBatchInternal(
      ctx.companyId,
      input.items.map((item, idx) => {
        const snapshotCost =
          item.unitCostSnapshot !== undefined && item.unitCostSnapshot !== null
            ? item.unitCostSnapshot.toFixed(4)
            : item.productId
              ? (costMap.get(item.productId) ?? null)
              : null;
        return {
          proposalId: created.id,
          lineNumber: idx + 1,
          itemKind: item.itemKind,
          billingKind: item.billingKind,
          productId: item.productId ?? null,
          serviceCatalogId: item.serviceCatalogId ?? null,
          sectionName: item.sectionName ?? null,
          skuOrCode: item.skuOrCode ?? null,
          description: item.description,
          detailedDescription: item.detailedDescription ?? null,
          unit: item.unit,
          quantity: item.quantity.toFixed(4),
          unitPrice: item.unitPrice.toFixed(4),
          unitCostSnapshot: snapshotCost,
          discount: item.discount.toFixed(2),
          totalPrice: totals.itemTotals[idx]!,
          billingCycle: item.billingKind === "recurring" ? (item.billingCycle ?? "monthly") : null,
        };
      }),
      tx,
    );

    await supersedePreviousProposalsInternal(
      ctx.companyId,
      opp.id,
      created.id,
      tx,
      input.markAsSent ? ["draft", "sent", "viewed"] : ["draft"],
    );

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
        eventType: input.markAsSent ? "proposal_sent" : "proposal_created",
        summary: input.markAsSent
          ? `Proposta ${code} gerada e marcada como enviada (${input.items.length} item(ns)).`
          : `Rascunho de proposta ${code} criado (${input.items.length} item(ns)).`,
        metadata: {
          proposalId: created.id,
          code,
          totalOneTimeAmount: totals.totalOneTimeAmount,
          totalMrrAmount: totals.totalMrrAmount,
        },
      },
      tx,
    );

    if (input.markAsSent && bundle.settings.autoMoveStageOnProposalSent) {
      await maybeAdvanceOpportunityOnProposalSentInternal(
        ctx.companyId,
        opp.id,
        ctx.userId,
        actorLabel ?? null,
        tx,
      );
    }

    return {
      success: true,
      proposal: created,
      publicUrl: `/proposta/${created.publicToken}`,
    };
  });
}

export async function updateDraftProposalService(
  ctx: CompanyContext,
  input: {
    proposalId: string;
    proposal: CrmProposalStandaloneDraftInput;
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
    const existing = await getCrmProposalByIdInternal(ctx.companyId, input.proposalId, tx);
    if (!existing) {
      return { success: false, error: "Proposta / orçamento não encontrado." };
    }
    if (existing.status !== "draft") {
      return {
        success: false,
        error:
          "Apenas orçamentos em rascunho podem ser editados diretamente. Para alterar uma proposta enviada, gere uma nova revisão (v2).",
      };
    }

    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, existing.opportunityId, tx);
    if (!opp) {
      return { success: false, error: "Negociação vinculada não encontrada." };
    }
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false, error: "Sem permissão para editar esta proposta." };
    }

    const totals = computeProposalTotals({
      items: input.items.map((item) => ({
        billingKind: item.billingKind,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discount: item.discount,
      })),
      globalDiscount: input.proposal.discountAmount,
      mrrDiscount: input.proposal.mrrDiscountAmount,
      freightAmount: input.proposal.freightAmount,
    });

    const costMap = await resolveProductCostMapInternal(ctx.companyId, input.items, tx);
    const validUntil = parseYmdDate(input.proposal.validUntil);
    const now = new Date();

    const updated = await updateCrmProposalInternal(
      ctx.companyId,
      existing.id,
      {
        title: input.proposal.title,
        validUntil,
        oneTimeSubtotal: totals.oneTimeSubtotal,
        mrrSubtotal: totals.mrrSubtotal,
        freightAmount: totals.freightAmount,
        discountAmount: totals.discountAmount,
        mrrDiscountAmount: totals.mrrDiscountAmount,
        totalOneTimeAmount: totals.totalOneTimeAmount,
        totalMrrAmount: totals.totalMrrAmount,
        paymentMethod: input.proposal.paymentMethod,
        installmentsCount: input.proposal.installmentsCount,
        paymentTerms: input.proposal.paymentTerms ?? null,
        scopeSummary: input.proposal.scopeSummary ?? null,
        deliveryTerms: input.proposal.deliveryTerms ?? null,
        warrantyTerms: input.proposal.warrantyTerms ?? null,
        notes: input.proposal.notes ?? null,
        internalNotes: input.proposal.internalNotes ?? null,
        ...(input.markAsSent ? { status: "sent" as const, sentAt: now } : {}),
      },
      tx,
    );

    if (!updated) {
      return { success: false, error: "Falha ao atualizar a proposta." };
    }

    await deleteCrmProposalItemsByProposalIdInternal(ctx.companyId, existing.id, tx);
    await createCrmProposalItemsBatchInternal(
      ctx.companyId,
      input.items.map((item, idx) => {
        const snapshotCost =
          item.unitCostSnapshot !== undefined && item.unitCostSnapshot !== null
            ? item.unitCostSnapshot.toFixed(4)
            : item.productId
              ? (costMap.get(item.productId) ?? null)
              : null;
        return {
          proposalId: existing.id,
          lineNumber: idx + 1,
          itemKind: item.itemKind,
          billingKind: item.billingKind,
          productId: item.productId ?? null,
          serviceCatalogId: item.serviceCatalogId ?? null,
          sectionName: item.sectionName ?? null,
          skuOrCode: item.skuOrCode ?? null,
          description: item.description,
          detailedDescription: item.detailedDescription ?? null,
          unit: item.unit,
          quantity: item.quantity.toFixed(4),
          unitPrice: item.unitPrice.toFixed(4),
          unitCostSnapshot: snapshotCost,
          discount: item.discount.toFixed(2),
          totalPrice: totals.itemTotals[idx]!,
          billingCycle: item.billingKind === "recurring" ? (item.billingCycle ?? "monthly") : null,
        };
      }),
      tx,
    );

    if (input.markAsSent) {
      await supersedePreviousProposalsInternal(
        ctx.companyId,
        opp.id,
        existing.id,
        tx,
        ["draft", "sent", "viewed"],
      );
    }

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
        eventType: input.markAsSent ? "proposal_sent" : "proposal_updated",
        summary: input.markAsSent
          ? `Rascunho ${existing.code} finalizado e marcado como enviado.`
          : `Rascunho ${existing.code} atualizado (${input.items.length} item(ns)).`,
        metadata: {
          proposalId: existing.id,
          code: existing.code,
          totalOneTimeAmount: totals.totalOneTimeAmount,
          totalMrrAmount: totals.totalMrrAmount,
        },
      },
      tx,
    );

    if (input.markAsSent && bundle.settings.autoMoveStageOnProposalSent) {
      await maybeAdvanceOpportunityOnProposalSentInternal(
        ctx.companyId,
        opp.id,
        ctx.userId,
        actorLabel ?? null,
        tx,
      );
    }

    return {
      success: true,
      proposal: updated,
      publicUrl: `/proposta/${updated.publicToken}`,
    };
  });
}

export async function duplicateProposalAsRevisionService(
  ctx: CompanyContext,
  sourceProposalId: string,
  actorLabel?: string | null,
): Promise<
  | { success: true; proposalId: string; code: string; opportunityId: string }
  | { success: false; error: string }
> {
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  return db.transaction(async (tx) => {
    const source = await getCrmProposalByIdInternal(ctx.companyId, sourceProposalId, tx);
    if (!source) {
      return { success: false, error: "Proposta original não encontrada." };
    }

    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, source.opportunityId, tx);
    if (!opp) {
      return { success: false, error: "Negociação vinculada não encontrada." };
    }
    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false, error: "Sem permissão para revisar propostas desta negociação." };
    }

    const sourceItems = await listCrmProposalItemsInternal(ctx.companyId, source.id, tx);
    const { proposalNumber, versionNumber } = await allocateNextProposalNumberInternal(
      ctx.companyId,
      opp.id,
      tx,
    );
    const code = formatProposalCode(proposalNumber, versionNumber);
    const publicToken = crypto.randomBytes(24).toString("hex");

    const defaultValidDate = new Date();
    defaultValidDate.setDate(defaultValidDate.getDate() + bundle.settings.proposalValidDaysDefault);

    const created = await createCrmProposalInternal(
      ctx.companyId,
      {
        opportunityId: opp.id,
        parentProposalId: source.id,
        proposalNumber,
        versionNumber,
        code,
        title: source.title,
        status: "draft",
        publicToken,
        validUntil: defaultValidDate,
        oneTimeSubtotal: source.oneTimeSubtotal,
        mrrSubtotal: source.mrrSubtotal,
        freightAmount: source.freightAmount,
        discountAmount: source.discountAmount,
        mrrDiscountAmount: source.mrrDiscountAmount,
        totalOneTimeAmount: source.totalOneTimeAmount,
        totalMrrAmount: source.totalMrrAmount,
        paymentMethod: source.paymentMethod,
        installmentsCount: source.installmentsCount,
        paymentTerms: source.paymentTerms,
        scopeSummary: source.scopeSummary,
        deliveryTerms: source.deliveryTerms,
        warrantyTerms: source.warrantyTerms,
        notes: source.notes,
        internalNotes: source.internalNotes,
        sentAt: null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    if (sourceItems.length > 0) {
      await createCrmProposalItemsBatchInternal(
        ctx.companyId,
        sourceItems.map((item, idx) => ({
          proposalId: created.id,
          lineNumber: idx + 1,
          itemKind: item.itemKind,
          billingKind: item.billingKind,
          productId: item.productId,
          serviceCatalogId: item.serviceCatalogId,
          sectionName: item.sectionName,
          skuOrCode: item.skuOrCode,
          description: item.description,
          detailedDescription: item.detailedDescription,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCostSnapshot: item.unitCostSnapshot,
          discount: item.discount,
          totalPrice: item.totalPrice,
          billingCycle: item.billingCycle,
        })),
        tx,
      );
    }

    // Substitui apenas outros rascunhos antigos; mantém a versão enviada ativa até que a nova seja disparada
    await supersedePreviousProposalsInternal(ctx.companyId, opp.id, created.id, tx, ["draft"]);

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "proposal_revised",
        summary: `Revisão ${code} criada em rascunho a partir de ${source.code}.`,
        metadata: { proposalId: created.id, parentProposalId: source.id, code },
      },
      tx,
    );

    return {
      success: true,
      proposalId: created.id,
      code: created.code,
      opportunityId: opp.id,
    };
  });
}

export type StandaloneProposalTarget =
  | { mode: "opportunity"; opportunityId: string }
  | { mode: "account"; accountId: string; opportunityTitle?: string | null }
  | { mode: "client"; clientId: string; opportunityTitle?: string | null }
  | {
      mode: "new_lead";
      leadName: string;
      phone?: string | null;
      email?: string | null;
      contactName?: string | null;
      opportunityTitle?: string | null;
    };

export async function createStandaloneProposalService(
  ctx: CompanyContext,
  input: {
    target: StandaloneProposalTarget;
    proposal: CrmProposalStandaloneDraftInput;
    items: CrmProposalItemInput[];
    markAsSent?: boolean;
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; proposal: CrmProposalRecord; opportunityId: string; publicUrl: string }
  | { success: false; error: string }
> {
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  const target = input.target;
  if (target.mode === "opportunity") {
    const res = await createProposalService(
      ctx,
      {
        proposal: {
          ...input.proposal,
          opportunityId: target.opportunityId,
        },
        items: input.items,
        markAsSent: input.markAsSent,
      },
      actorLabel,
    );
    if (!res.success) return res;
    return {
      success: true,
      proposal: res.proposal,
      opportunityId: res.proposal.opportunityId,
      publicUrl: res.publicUrl,
    };
  }

  const defaultPipeline =
    bundle.pipelines.find((p) => p.isDefault) ?? bundle.pipelines[0];
  if (!defaultPipeline) {
    return { success: false, error: "Nenhum funil comercial configurado para esta empresa." };
  }

  const oppId = await db.transaction(async (tx) => {
    const stages = await listCrmPipelineStagesInternal(ctx.companyId, defaultPipeline.id, tx);
    const openStages = stages
      .filter((s) => s.kind === "open")
      .sort((a, b) => a.position - b.position);
    const proposalStage =
      openStages.find(
        (s) =>
          s.name.toLowerCase().includes("proposta") ||
          s.name.toLowerCase().includes("orçamento") ||
          s.name.toLowerCase().includes("orcamento"),
      ) ?? openStages[0];

    if (!proposalStage) {
      throw new Error("Etapa inicial do funil não encontrada.");
    }

    let accountId: string;
    let defaultOppTitle: string;

    if (target.mode === "account") {
      const acc = await getCrmAccountByIdInternal(ctx.companyId, target.accountId, tx);
      if (!acc) throw new Error("Conta / lead não encontrado.");
      if (!canActorAccessCrmOwner(ctx, acc.ownerUserId)) {
        throw new Error("Sem permissão para criar orçamento nesta conta.");
      }
      accountId = acc.id;
      defaultOppTitle =
        target.opportunityTitle?.trim() || input.proposal.title || `Negócio — ${acc.name}`;
    } else if (target.mode === "client") {
      const client = await getClientByIdInternal(ctx.companyId, target.clientId, tx);
      if (!client || client.archivedAt) {
        throw new Error("Cliente não encontrado no ERP.");
      }
      let acc = await findCrmAccountByClientIdInternal(ctx.companyId, client.id, tx);
      if (!acc) {
        acc = await createCrmAccountInternal(
          ctx.companyId,
          {
            ownerUserId: ctx.userId,
            clientId: client.id,
            name: client.legalName || client.name,
            tradeName: client.tradeName || client.name,
            personType: client.personType,
            normalizedDocument: client.document,
            origin: "existing_base",
            phone: client.phone,
            email: client.email,
          },
          tx,
        );
      }
      accountId = acc.id;
      defaultOppTitle =
        target.opportunityTitle?.trim() ||
        input.proposal.title ||
        `Orçamento — ${client.tradeName || client.name}`;
    } else {
      const leadName = target.leadName.trim();
      if (leadName.length < 2) {
        throw new Error("Informe o nome do cliente / lead.");
      }
      const acc = await createCrmAccountInternal(
        ctx.companyId,
        {
          ownerUserId: ctx.userId,
          name: leadName,
          phone: target.phone?.trim() || null,
          email: target.email?.trim() || null,
          origin: "manual",
        },
        tx,
      );
      if (target.contactName?.trim()) {
        await createCrmContactInternal(
          ctx.companyId,
          {
            accountId: acc.id,
            name: target.contactName.trim(),
            phone: target.phone?.trim() || null,
            email: target.email?.trim() || null,
            isPrimary: true,
          },
          tx,
        );
      }
      accountId = acc.id;
      defaultOppTitle =
        target.opportunityTitle?.trim() || input.proposal.title || `Negócio — ${leadName}`;
    }

    const opp = await createCrmOpportunityInternal(
      ctx.companyId,
      {
        pipelineId: defaultPipeline.id,
        stageId: proposalStage.id,
        accountId,
        ownerUserId: ctx.userId,
        title: defaultOppTitle.slice(0, 180),
        saleType: inferSaleTypeFromItems(input.items),
        isInboxLead: false,
        origin: input.target.mode === "client" ? "existing_base" : "manual",
        createdByUserId: ctx.userId,
      },
      tx,
    );

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "opportunity_created",
        summary: `Negociação criada automaticamente ao montar orçamento "${input.proposal.title}".`,
      },
      tx,
    );

    return opp.id;
  }).catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : "Erro ao vincular cliente/negociação.";
    return { error: msg } as const;
  });

  if (typeof oppId !== "string") {
    return { success: false, error: oppId.error };
  }

  const created = await createProposalService(
    ctx,
    {
      proposal: {
        ...input.proposal,
        opportunityId: oppId,
      },
      items: input.items,
      markAsSent: input.markAsSent,
    },
    actorLabel,
  );

  if (!created.success) return created;
  return {
    success: true,
    proposal: created.proposal,
    opportunityId: oppId,
    publicUrl: created.publicUrl,
  };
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
  seller: {
    name: string | null;
    email: string | null;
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

  const sellerUserId = opp.ownerUserId ?? proposal.createdByUserId;
  const [account, sellerUser] = await Promise.all([
    getCrmAccountByIdInternal(proposal.companyId, opp.accountId),
    sellerUserId ? getUserById(sellerUserId) : Promise.resolve(undefined),
  ]);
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
        await notifyProposalOwnerEventInternal({
          companyId: proposal.companyId,
          eventKind: "viewed",
          proposal: updated,
          opportunity: opp,
          customerName: account.tradeName || account.name,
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
    seller: {
      name: sellerUser?.name ?? null,
      email: sellerUser?.email ?? null,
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
  const txResult = await db.transaction(async (tx) => {
    const proposal = await getCrmProposalByPublicTokenInternal(input.token, tx);
    if (!proposal) {
      return { success: false as const, error: "Proposta não encontrada." };
    }
    if (proposal.status === "accepted") {
      return { success: true as const, alreadyAccepted: true };
    }
    if (proposal.status === "superseded") {
      return {
        success: false as const,
        error: "Esta versão da proposta foi substituída por uma versão mais recente.",
      };
    }
    if (proposal.status === "expired" || isProposalExpired(proposal.validUntil)) {
      return {
        success: false as const,
        error: "O prazo de validade desta proposta expirou. Solicite uma atualização ao vendedor.",
      };
    }

    const opp = await getCrmOpportunityByIdInternal(proposal.companyId, proposal.opportunityId, tx);
    const account = opp
      ? await getCrmAccountByIdInternal(proposal.companyId, opp.accountId, tx)
      : null;
    const now = new Date();
    const cleanedDoc = input.acceptedByDocument?.replace(/\D/g, "") || null;

    await updateCrmProposalInternal(
      proposal.companyId,
      proposal.id,
      {
        status: "accepted",
        acceptedAt: now,
        acceptedByName: input.acceptedByName.trim(),
        acceptedByDocument: cleanedDoc,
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
            acceptedByDocument: cleanedDoc,
          },
        },
        tx,
      );
    }

    return {
      success: true as const,
      alreadyAccepted: false,
      notifyPayload: opp
        ? {
            companyId: proposal.companyId,
            proposal,
            opportunity: opp,
            customerName: account?.tradeName || account?.name || input.acceptedByName.trim(),
            acceptedByName: input.acceptedByName.trim(),
            acceptedByDocument: cleanedDoc,
          }
        : null,
    };
  });

  if (!txResult.success) return txResult;
  if (!txResult.alreadyAccepted && txResult.notifyPayload) {
    await notifyProposalOwnerEventInternal({
      companyId: txResult.notifyPayload.companyId,
      eventKind: "accepted",
      proposal: txResult.notifyPayload.proposal,
      opportunity: txResult.notifyPayload.opportunity,
      customerName: txResult.notifyPayload.customerName,
      acceptedByName: txResult.notifyPayload.acceptedByName,
      acceptedByDocument: txResult.notifyPayload.acceptedByDocument,
    });
  }

  return { success: true, alreadyAccepted: txResult.alreadyAccepted };
}

export async function rejectPublicProposalService(input: {
  token: string;
  reason: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  const txResult = await db.transaction(async (tx) => {
    const proposal = await getCrmProposalByPublicTokenInternal(input.token, tx);
    if (!proposal) {
      return { success: false as const, error: "Proposta não encontrada." };
    }
    if (proposal.status === "accepted") {
      return { success: false as const, error: "Esta proposta já foi aprovada." };
    }
    if (proposal.status === "superseded") {
      return { success: false as const, error: "Esta versão foi substituída por uma mais recente." };
    }

    const opp = await getCrmOpportunityByIdInternal(proposal.companyId, proposal.opportunityId, tx);
    const account = opp
      ? await getCrmAccountByIdInternal(proposal.companyId, opp.accountId, tx)
      : null;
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

    return {
      success: true as const,
      notifyPayload: opp
        ? {
            companyId: proposal.companyId,
            proposal,
            opportunity: opp,
            customerName: account?.tradeName || account?.name || "Cliente",
            rejectionReason: input.reason.trim(),
          }
        : null,
    };
  });

  if (!txResult.success) return txResult;
  if (txResult.notifyPayload) {
    await notifyProposalOwnerEventInternal({
      companyId: txResult.notifyPayload.companyId,
      eventKind: "rejected",
      proposal: txResult.notifyPayload.proposal,
      opportunity: txResult.notifyPayload.opportunity,
      customerName: txResult.notifyPayload.customerName,
      rejectionReason: txResult.notifyPayload.rejectionReason,
    });
  }

  return { success: true };
}
