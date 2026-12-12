import { forbidden, notFound, redirect } from "next/navigation";

import {
  ProposalEditorClient,
  type EditorCatalogProduct,
} from "@/components/crm/proposal-editor-client";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { getCompanyById } from "@/server/dal/companies";
import { ForbiddenError } from "@/server/dal/context";
import { getCrmAccountById } from "@/server/dal/crm-accounts";
import { getCrmOpportunityById } from "@/server/dal/crm-opportunities";
import { listCrmProposalItemsInternal } from "@/server/dal/crm-proposal-items";
import { getCrmProposalById } from "@/server/dal/crm-proposals";
import { listProductOptions } from "@/server/dal/products";
import { listServiceCatalog } from "@/server/dal/service-catalog";
import { listStockBalances } from "@/server/dal/stock-balances";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type EditProposalPageProps = {
  params: Promise<{ id: string }>;
};

export default async function EditProposalPage({ params }: EditProposalPageProps) {
  const ctx = await requireCompanyPagePermission("crm:proposals:manage");

  const [{ id }, bundle, company, productOpts, serviceRes, stockBalances] = await Promise.all([
    params,
    ensureCrmInitializedForCompany(ctx.companyId),
    getCompanyById(ctx.companyId),
    listProductOptions(),
    listServiceCatalog({ q: "", status: "active" }),
    listStockBalances(),
  ]);

  if (!bundle.settings.enabled) {
    redirect("/crm");
  }

  const proposal = await getCrmProposalById(id);
  if (!proposal) notFound();

  if (proposal.status !== "draft") {
    redirect(`/crm/proposals/${proposal.id}`);
  }

  let opp: Awaited<ReturnType<typeof getCrmOpportunityById>> = null;
  try {
    opp = await getCrmOpportunityById(proposal.opportunityId);
  } catch (err) {
    if (err instanceof ForbiddenError) forbidden();
    throw err;
  }
  if (!opp) notFound();
  if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
    forbidden();
  }

  const [account, items] = await Promise.all([
    getCrmAccountById(opp.accountId),
    listCrmProposalItemsInternal(ctx.companyId, proposal.id),
  ]);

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

  const oneTimeDiscount = Math.max(
    0,
    Number(proposal.discountAmount) - Number(proposal.mrrDiscountAmount),
  );

  return (
    <ProposalEditorClient
      mode="edit"
      lockedOpportunity={{
        id: opp.id,
        title: opp.title,
        customerName: account?.tradeName || account?.name || "Cliente",
      }}
      opportunities={[]}
      accounts={[]}
      clients={[]}
      products={catalogProducts}
      services={catalogServices}
      companyName={company?.name ?? "Nossa Empresa"}
      canViewMargin={canViewMargin}
      initialData={{
        id: proposal.id,
        code: proposal.code,
        opportunityId: opp.id,
        title: proposal.title,
        validUntil: proposal.validUntil ? proposal.validUntil.toISOString().slice(0, 10) : "",
        freightAmount: Number(proposal.freightAmount),
        discountAmount: oneTimeDiscount,
        mrrDiscountAmount: Number(proposal.mrrDiscountAmount),
        paymentMethod: proposal.paymentMethod,
        installmentsCount: proposal.installmentsCount,
        paymentTerms: proposal.paymentTerms ?? "",
        scopeSummary: proposal.scopeSummary ?? "",
        deliveryTerms: proposal.deliveryTerms ?? "",
        warrantyTerms: proposal.warrantyTerms ?? "",
        notes: proposal.notes ?? "",
        internalNotes: proposal.internalNotes ?? "",
        items: items.map((i) => ({
          itemKind: i.itemKind,
          billingKind: i.billingKind,
          productId: i.productId,
          serviceCatalogId: i.serviceCatalogId,
          sectionName: i.sectionName ?? "",
          skuOrCode: i.skuOrCode,
          description: i.description,
          detailedDescription: i.detailedDescription ?? "",
          unit: i.unit,
          quantity: Number(i.quantity),
          unitPrice: Number(i.unitPrice),
          unitCostSnapshot:
            canViewMargin && i.unitCostSnapshot !== null ? Number(i.unitCostSnapshot) : null,
          discount: Number(i.discount),
          billingCycle:
            (i.billingCycle as "monthly" | "quarterly" | "semiannual" | "annual" | null) ??
            "monthly",
        })),
      }}
    />
  );
}
