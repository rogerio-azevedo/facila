import { forbidden, notFound, redirect } from "next/navigation";

import { OpportunityDetailClient } from "@/components/crm/opportunity-detail-client";
import { auth } from "@/server/auth";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { getOpportunityErpProgress } from "@/server/crm/erp-handoff-service";
import { getCompanyById } from "@/server/dal/companies";
import { ForbiddenError } from "@/server/dal/context";
import { getCrmAccountById } from "@/server/dal/crm-accounts";
import { listCrmActivities } from "@/server/dal/crm-activities";
import { listCrmEvents } from "@/server/dal/crm-events";
import { getCrmOpportunityById } from "@/server/dal/crm-opportunities";
import { listCrmProposalItemsByProposalIds } from "@/server/dal/crm-proposal-items";
import { listCrmProposalsByOpportunityId } from "@/server/dal/crm-proposals";
import { listProductOptions } from "@/server/dal/products";
import { listServiceCatalog } from "@/server/dal/service-catalog";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type OpportunityPageProps = {
  params: Promise<{ id: string }>;
};

export default async function OpportunityDetailPage({ params }: OpportunityPageProps) {
  const ctx = await requireCompanyPagePermission("crm:read");

  const [{ id }, bundle, session, company] = await Promise.all([
    params,
    ensureCrmInitializedForCompany(ctx.companyId),
    auth(),
    getCompanyById(ctx.companyId),
  ]);

  if (!bundle.settings.enabled) {
    redirect("/crm");
  }

  let opp: Awaited<ReturnType<typeof getCrmOpportunityById>> = null;
  let scopeForbidden = false;
  try {
    opp = await getCrmOpportunityById(id);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      scopeForbidden = true;
    } else {
      throw err;
    }
  }
  if (scopeForbidden) forbidden();
  if (!opp) notFound();

  let account: Awaited<ReturnType<typeof getCrmAccountById>> = null;
  let accountForbidden = false;
  try {
    account = await getCrmAccountById(opp.accountId);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      accountForbidden = true;
    } else {
      throw err;
    }
  }
  if (accountForbidden) forbidden();
  if (!account) notFound();

  const [proposals, activities, events, erpProgress, productOpts, serviceRes] =
    await Promise.all([
      listCrmProposalsByOpportunityId(opp.id),
      listCrmActivities({ opportunityId: opp.id, limit: 100 }),
      listCrmEvents({ opportunityId: opp.id, limit: 100 }),
      getOpportunityErpProgress(ctx.companyId, opp.id),
      listProductOptions(),
      listServiceCatalog({ q: "", status: "active" }),
    ]);

  const proposalItems = await listCrmProposalItemsByProposalIds(proposals.map((p) => p.id));
  const proposalHasProducts = new Set(
    proposalItems
      .filter((i) => i.itemKind === "product" && i.productId && i.billingKind === "one_time")
      .map((i) => i.proposalId),
  );

  const openStages = bundle.stages
    .filter((s) => s.pipelineId === opp.pipelineId && s.kind === "open")
    .sort((a, b) => a.position - b.position)
    .map((s) => ({ id: s.id, name: s.name, probabilityPercent: s.probabilityPercent }));

  const lossReasonName = opp.lossReasonId
    ? (bundle.lossReasons.find((r) => r.id === opp.lossReasonId)?.name ?? null)
    : null;

  return (
    <OpportunityDetailClient
      opportunity={{
        id: opp.id,
        pipelineId: opp.pipelineId,
        stageId: opp.stageId,
        accountId: opp.accountId,
        title: opp.title,
        saleType: opp.saleType,
        status: opp.status,
        estimatedOneTimeAmount:
          opp.estimatedOneTimeAmount !== null ? Number(opp.estimatedOneTimeAmount) : null,
        estimatedMrrAmount: opp.estimatedMrrAmount !== null ? Number(opp.estimatedMrrAmount) : null,
        expectedCloseDate: opp.expectedCloseDate
          ? opp.expectedCloseDate.toISOString().slice(0, 10)
          : null,
        origin: opp.origin,
        notes: opp.notes,
        conversionStatus: opp.conversionStatus,
        conversionPendingReason: opp.conversionPendingReason,
        lossReasonName,
        lossNotes: opp.lossNotes,
        version: opp.version,
        wonAt: opp.wonAt ? opp.wonAt.toISOString() : null,
        lostAt: opp.lostAt ? opp.lostAt.toISOString() : null,
        createdAt: opp.createdAt.toISOString(),
      }}
      account={{
        id: account.id,
        name: account.name,
        tradeName: account.tradeName,
        normalizedDocument: account.normalizedDocument,
        clientId: account.clientId,
        phone: account.phone,
        email: account.email,
      }}
      openStages={openStages}
      lossReasons={bundle.lossReasons
        .filter((r) => r.isActive)
        .map((r) => ({ id: r.id, name: r.name }))}
      proposals={proposals.map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        status: p.status,
        publicToken: p.publicToken,
        validUntil: p.validUntil ? p.validUntil.toISOString().slice(0, 10) : null,
        totalOneTimeAmount: Number(p.totalOneTimeAmount),
        totalMrrAmount: Number(p.totalMrrAmount),
        viewCount: p.viewCount,
        lastViewedAt: p.lastViewedAt ? p.lastViewedAt.toISOString() : null,
        acceptedAt: p.acceptedAt ? p.acceptedAt.toISOString() : null,
        acceptedByName: p.acceptedByName,
        rejectionReason: p.rejectionReason,
        createdAt: p.createdAt.toISOString(),
        hasProductItems: proposalHasProducts.has(p.id),
      }))}
      activities={activities.map((a) => ({
        id: a.id,
        type: a.type,
        status: a.status,
        title: a.title,
        dueAt: a.dueAt ? a.dueAt.toISOString() : null,
        completedAt: a.completedAt ? a.completedAt.toISOString() : null,
        outcome: a.outcome,
        notes: a.notes,
        aiVoiceTranscript: a.aiVoiceTranscript,
        createdAt: a.createdAt.toISOString(),
      }))}
      events={events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        actorLabel: e.actorLabel,
        summary: e.summary,
        createdAt: e.createdAt.toISOString(),
      }))}
      erpProgress={erpProgress}
      products={productOpts.map((p) => ({
        id: p.id,
        sku: p.sku,
        name: p.name,
        unit: p.unit,
        unitPrice: Number(p.unitPrice),
      }))}
      services={serviceRes.items.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        unit: s.unit,
        unitPrice: Number(s.unitPrice),
      }))}
      companyName={company?.name ?? "Nossa Empresa"}
      sellerName={session?.user?.name ?? "Consultor"}
      defaultValidDays={bundle.settings.proposalValidDaysDefault}
      defaultProposalTerms={bundle.settings.proposalTermsDefault}
      whatsappTemplate={bundle.settings.whatsappDefaultTemplate}
      canCreateContract={can(ctx, "contracts:manage")}
      canCreateSalesOrder={can(ctx, "crm:handoff:sales-order") || can(ctx, "sales-orders:manage")}
      canCreateServiceOrder={
        can(ctx, "crm:handoff:service-order") || can(ctx, "service-orders:manage")
      }
    />
  );
}
