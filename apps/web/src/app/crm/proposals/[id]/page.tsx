import { forbidden, notFound, redirect } from "next/navigation";

import { ProposalDetailClient } from "@/components/crm/proposal-detail-client";
import { isProposalExpired } from "@/lib/crm-helpers";
import { auth } from "@/server/auth";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { getOpportunityErpProgress } from "@/server/crm/erp-handoff-service";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { getCompanyById } from "@/server/dal/companies";
import { ForbiddenError } from "@/server/dal/context";
import { getCrmAccountById } from "@/server/dal/crm-accounts";
import { listCrmContactsByAccountId } from "@/server/dal/crm-contacts";
import { getCrmOpportunityById } from "@/server/dal/crm-opportunities";
import { listCrmProposalCommunicationsByProposalId } from "@/server/dal/crm-proposal-communications";
import { listCrmProposalItemsInternal } from "@/server/dal/crm-proposal-items";
import {
  getCrmProposalById,
  listCrmProposalsByOpportunityId,
} from "@/server/dal/crm-proposals";
import { getMailTransportStatus } from "@/server/email/smtp-sender";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ProposalDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ProposalDetailPage({
  params,
  searchParams,
}: ProposalDetailPageProps) {
  const ctx = await requireCompanyPagePermission("crm:read");

  const [{ id }, query, bundle, session, company] = await Promise.all([
    params,
    searchParams,
    ensureCrmInitializedForCompany(ctx.companyId),
    auth(),
    getCompanyById(ctx.companyId),
  ]);

  if (!bundle.settings.enabled) {
    redirect("/crm");
  }

  const proposal = await getCrmProposalById(id);
  if (!proposal) notFound();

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

  let account: Awaited<ReturnType<typeof getCrmAccountById>> = null;
  try {
    account = await getCrmAccountById(opp.accountId);
  } catch (err) {
    if (err instanceof ForbiddenError) forbidden();
    throw err;
  }
  if (!account) notFound();

  const [items, contacts, communications, siblingVersions, erpProgress] = await Promise.all([
    listCrmProposalItemsInternal(ctx.companyId, proposal.id),
    listCrmContactsByAccountId(account.id),
    listCrmProposalCommunicationsByProposalId(proposal.id),
    listCrmProposalsByOpportunityId(opp.id),
    getOpportunityErpProgress(ctx.companyId, opp.id),
  ]);

  const canViewMargin = ctx.role !== "sales" || bundle.settings.allowSalesViewMargin;
  const effectiveExpired =
    proposal.status === "expired" ||
    (proposal.status !== "accepted" &&
      proposal.status !== "superseded" &&
      proposal.status !== "draft" &&
      isProposalExpired(proposal.validUntil));

  const mailStatus = getMailTransportStatus();

  return (
    <ProposalDetailClient
      proposal={{
        id: proposal.id,
        code: proposal.code,
        title: proposal.title,
        status: effectiveExpired ? "expired" : proposal.status,
        rawStatus: proposal.status,
        versionNumber: proposal.versionNumber,
        publicToken: proposal.publicToken,
        validUntil: proposal.validUntil ? proposal.validUntil.toISOString().slice(0, 10) : null,
        oneTimeSubtotal: Number(proposal.oneTimeSubtotal),
        mrrSubtotal: Number(proposal.mrrSubtotal),
        freightAmount: Number(proposal.freightAmount),
        discountAmount: Number(proposal.discountAmount),
        mrrDiscountAmount: Number(proposal.mrrDiscountAmount),
        totalOneTimeAmount: Number(proposal.totalOneTimeAmount),
        totalMrrAmount: Number(proposal.totalMrrAmount),
        paymentMethod: proposal.paymentMethod,
        installmentsCount: proposal.installmentsCount,
        paymentTerms: proposal.paymentTerms,
        scopeSummary: proposal.scopeSummary,
        deliveryTerms: proposal.deliveryTerms,
        warrantyTerms: proposal.warrantyTerms,
        notes: proposal.notes,
        internalNotes: proposal.internalNotes,
        sentAt: proposal.sentAt ? proposal.sentAt.toISOString() : null,
        firstViewedAt: proposal.firstViewedAt ? proposal.firstViewedAt.toISOString() : null,
        lastViewedAt: proposal.lastViewedAt ? proposal.lastViewedAt.toISOString() : null,
        viewCount: proposal.viewCount,
        acceptedAt: proposal.acceptedAt ? proposal.acceptedAt.toISOString() : null,
        acceptedByName: proposal.acceptedByName,
        acceptedByDocument: proposal.acceptedByDocument,
        acceptedByIp: proposal.acceptedByIp,
        rejectedAt: proposal.rejectedAt ? proposal.rejectedAt.toISOString() : null,
        rejectionReason: proposal.rejectionReason,
        createdAt: proposal.createdAt.toISOString(),
      }}
      items={items.map((item) => ({
        id: item.id,
        itemKind: item.itemKind,
        billingKind: item.billingKind,
        productId: item.productId,
        sectionName: item.sectionName,
        skuOrCode: item.skuOrCode,
        description: item.description,
        detailedDescription: item.detailedDescription,
        unit: item.unit,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discount),
        totalPrice: Number(item.totalPrice),
        unitCostSnapshot:
          canViewMargin && item.unitCostSnapshot !== null ? Number(item.unitCostSnapshot) : null,
        billingCycle: item.billingCycle,
      }))}
      opportunity={{
        id: opp.id,
        title: opp.title,
        status: opp.status,
        saleType: opp.saleType,
        version: opp.version,
      }}
      account={{
        id: account.id,
        name: account.name,
        tradeName: account.tradeName,
        normalizedDocument: account.normalizedDocument,
        clientId: account.clientId,
        email: account.email,
        phone: account.phone,
      }}
      contacts={contacts.map((c) => ({
        name: c.name,
        email: c.email,
        phone: c.phone,
        roleTitle: c.roleTitle,
      }))}
      communications={communications.map((c) => ({
        id: c.id,
        channel: c.channel,
        recipient: c.recipient,
        subject: c.subject,
        includePdfAttachment: c.includePdfAttachment,
        status: c.status,
        errorMessage: c.errorMessage,
        sentAt: c.sentAt.toISOString(),
      }))}
      siblingVersions={siblingVersions.map((v) => ({
        id: v.id,
        code: v.code,
        status: v.status,
        createdAt: v.createdAt.toISOString(),
      }))}
      erpProgress={erpProgress}
      companyName={company?.name ?? "Nossa Empresa"}
      sellerName={session?.user?.name ?? "Consultor"}
      emailConfigured={mailStatus.configured}
      defaultEmailSubject={bundle.settings.proposalEmailSubjectTemplate}
      defaultEmailBody={bundle.settings.proposalEmailBodyTemplate}
      canViewMargin={canViewMargin}
      canCreateSalesOrder={can(ctx, "crm:handoff:sales-order") || can(ctx, "sales-orders:manage")}
      canCreateServiceOrder={
        can(ctx, "crm:handoff:service-order") || can(ctx, "service-orders:manage")
      }
      canCreateDirectReceivables={can(ctx, "accounts-receivable:manage")}
      canCreateContract={can(ctx, "contracts:manage")}
      initialOpenSend={query.openSend === "1"}
    />
  );
}
