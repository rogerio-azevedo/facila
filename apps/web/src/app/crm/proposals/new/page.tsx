import { forbidden, redirect } from "next/navigation";

import {
  ProposalEditorClient,
  type EditorCatalogProduct,
} from "@/components/crm/proposal-editor-client";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { listClientOptions } from "@/server/dal/clients";
import { getCompanyById } from "@/server/dal/companies";
import { ForbiddenError } from "@/server/dal/context";
import {
  getCrmAccountById,
  listCrmAccounts,
  listCrmAccountsByIds,
} from "@/server/dal/crm-accounts";
import { listCrmActivities } from "@/server/dal/crm-activities";
import {
  getCrmOpportunityById,
  listCrmOpportunities,
} from "@/server/dal/crm-opportunities";
import { listProductOptions } from "@/server/dal/products";
import { listServiceCatalog } from "@/server/dal/service-catalog";
import { listStockBalances } from "@/server/dal/stock-balances";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type NewProposalPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewProposalPage({ searchParams }: NewProposalPageProps) {
  const ctx = await requireCompanyPagePermission("crm:proposals:manage");

  const [params, bundle, company, productOpts, serviceRes, stockBalances] = await Promise.all([
    searchParams,
    ensureCrmInitializedForCompany(ctx.companyId),
    getCompanyById(ctx.companyId),
    listProductOptions(),
    listServiceCatalog({ q: "", status: "active" }),
    listStockBalances(),
  ]);

  if (!bundle.settings.enabled) {
    redirect("/crm");
  }

  const canViewMargin = ctx.role !== "sales" || bundle.settings.allowSalesViewMargin;

  const stockByProductId = new Map<string, number>();
  for (const sb of stockBalances) {
    const qty = Number(sb.quantity || 0) - Number(sb.reservedQuantity || 0);
    stockByProductId.set(sb.productId, (stockByProductId.get(sb.productId) ?? 0) + qty);
  }

  const catalogProducts: EditorCatalogProduct[] = productOpts.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    unit: p.unit,
    unitPrice: Number(p.unitPrice),
    costPrice: canViewMargin && p.costPrice !== null ? Number(p.costPrice) : null,
    availableStock: Math.max(0, Number((stockByProductId.get(p.id) ?? 0).toFixed(2))),
    warrantyMonths: p.warrantyMonths,
  }));

  const catalogServices = serviceRes.items.map((s) => ({
    id: s.id,
    code: s.code,
    name: s.name,
    unit: s.unit,
    unitPrice: Number(s.unitPrice),
  }));

  const oppIdParam = typeof params.opportunityId === "string" ? params.opportunityId : null;
  const fromVisitParam = params.fromVisit === "1";

  let lockedOpportunity: { id: string; title: string; customerName: string } | null = null;
  let prefilledScope = "";

  if (oppIdParam) {
    let opp: Awaited<ReturnType<typeof getCrmOpportunityById>> = null;
    try {
      opp = await getCrmOpportunityById(oppIdParam);
    } catch (err) {
      if (err instanceof ForbiddenError) forbidden();
      throw err;
    }
    if (opp) {
      if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
        forbidden();
      }
      const [acc, visitActs] = await Promise.all([
        getCrmAccountById(opp.accountId),
        listCrmActivities({ opportunityId: opp.id, limit: 30 }),
      ]);
      lockedOpportunity = {
        id: opp.id,
        title: opp.title,
        customerName: acc?.tradeName || acc?.name || "Cliente",
      };
      const latestVisit = visitActs.find(
        (a) => a.type === "visit" && (a.notes || a.aiVoiceTranscript),
      );
      if (latestVisit) {
        prefilledScope = [latestVisit.notes, latestVisit.aiVoiceTranscript]
          .filter(Boolean)
          .join("\n\n");
      }
    }
  }

  const [openOpps, accounts, clientOpts] = lockedOpportunity
    ? [[], [], []]
    : await Promise.all([
        listCrmOpportunities({ status: "open", limit: 200 }),
        listCrmAccounts({ limit: 200 }),
        listClientOptions(),
      ]);

  const oppAccounts =
    openOpps.length > 0
      ? await listCrmAccountsByIds([...new Set(openOpps.map((o) => o.accountId))])
      : [];
  const oppAccMap = new Map(oppAccounts.map((a) => [a.id, a] as const));

  const validDate = new Date(
    Date.now() + bundle.settings.proposalValidDaysDefault * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  return (
    <ProposalEditorClient
      mode="create"
      lockedOpportunity={lockedOpportunity}
      opportunities={openOpps.map((o) => {
        const a = oppAccMap.get(o.accountId);
        return {
          id: o.id,
          title: o.title,
          customerName: a?.tradeName || a?.name || "Conta",
          accountId: o.accountId,
        };
      })}
      accounts={accounts.map((a) => ({
        id: a.id,
        name: a.name,
        tradeName: a.tradeName,
      }))}
      clients={clientOpts.map((c) => ({ id: c.id, name: c.name }))}
      products={catalogProducts}
      services={catalogServices}
      companyName={company?.name ?? "Nossa Empresa"}
      canViewMargin={canViewMargin}
      fromVisitPrefill={Boolean(fromVisitParam && prefilledScope)}
      initialData={{
        opportunityId: lockedOpportunity?.id,
        title: lockedOpportunity ? `Proposta / Orçamento — ${lockedOpportunity.title}` : "",
        validUntil: validDate,
        freightAmount: 0,
        discountAmount: 0,
        mrrDiscountAmount: 0,
        paymentMethod: "boleto",
        installmentsCount: 1,
        paymentTerms: bundle.settings.proposalTermsDefault ?? "",
        scopeSummary: prefilledScope,
        deliveryTerms: "",
        warrantyTerms: "",
        notes: "",
        internalNotes: "",
        items: [],
      }}
    />
  );
}
