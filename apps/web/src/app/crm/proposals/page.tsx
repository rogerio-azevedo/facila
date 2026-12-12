import Link from "next/link";

import {
  ProposalsListClient,
  type ProposalListRowDto,
} from "@/components/crm/proposals-list-client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { isProposalExpired } from "@/lib/crm-helpers";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { listCompanyDirectoryOptions } from "@/server/dal/company-members";
import { listCrmAccountsByIds } from "@/server/dal/crm-accounts";
import { listCrmOpportunities } from "@/server/dal/crm-opportunities";
import { listCrmProposalCommunicationsByProposalIds } from "@/server/dal/crm-proposal-communications";
import { listCrmProposalsForCompany } from "@/server/dal/crm-proposals";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function CrmProposalsPage() {
  const ctx = await requireCompanyPagePermission("crm:read");

  const [bundle, opportunities, members] = await Promise.all([
    ensureCrmInitializedForCompany(ctx.companyId),
    listCrmOpportunities({ limit: 500 }),
    listCompanyDirectoryOptions(ctx.companyId, { includeSuspended: true }),
  ]);

  if (!bundle.settings.enabled) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Propostas / Orçamentos"
          description="Módulo CRM desativado nas configurações desta empresa."
          actions={
            can(ctx, "crm:settings:manage") ? (
              <Button size="sm" asChild>
                <Link href="/crm/settings">Ativar CRM</Link>
              </Button>
            ) : null
          }
        />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Ative o módulo de CRM para gerenciar e enviar propostas e orçamentos.
          </CardContent>
        </Card>
      </div>
    );
  }

  const oppIds = opportunities.map((o) => o.id);
  const accountIds = [...new Set(opportunities.map((o) => o.accountId))];

  const [proposals, accounts] = await Promise.all([
    listCrmProposalsForCompany({
      opportunityIds: oppIds,
      includeSuperseded: true,
      limit: 300,
    }),
    listCrmAccountsByIds(accountIds),
  ]);

  const comms = await listCrmProposalCommunicationsByProposalIds(proposals.map((p) => p.id));

  const oppById = new Map(opportunities.map((o) => [o.id, o] as const));
  const accById = new Map(accounts.map((a) => [a.id, a] as const));
  const memberNameById = new Map(members.map((m) => [m.userId, m.name] as const));
  const commCountByProposalId = new Map<string, number>();
  for (const comm of comms) {
    if (comm.status === "sent") {
      commCountByProposalId.set(
        comm.proposalId,
        (commCountByProposalId.get(comm.proposalId) ?? 0) + 1,
      );
    }
  }

  const rows: ProposalListRowDto[] = proposals.map((p) => {
    const opp = oppById.get(p.opportunityId);
    const acc = opp ? accById.get(opp.accountId) : undefined;
    const effectiveExpired =
      p.status === "expired" ||
      (p.status !== "accepted" &&
        p.status !== "superseded" &&
        p.status !== "draft" &&
        isProposalExpired(p.validUntil));

    return {
      id: p.id,
      code: p.code,
      title: p.title,
      status: effectiveExpired ? "expired" : p.status,
      rawStatus: p.status,
      versionNumber: p.versionNumber,
      publicToken: p.publicToken,
      opportunityId: p.opportunityId,
      opportunityTitle: opp?.title ?? "Negociação",
      opportunityStatus: opp?.status ?? "open",
      accountId: opp?.accountId ?? "",
      customerName: acc?.tradeName || acc?.name || "Cliente",
      ownerUserId: opp?.ownerUserId ?? p.createdByUserId ?? null,
      ownerName:
        (opp?.ownerUserId ? memberNameById.get(opp.ownerUserId) : null) ??
        (p.createdByUserId ? memberNameById.get(p.createdByUserId) : null) ??
        null,
      totalOneTimeAmount: Number(p.totalOneTimeAmount),
      totalMrrAmount: Number(p.totalMrrAmount),
      validUntil: p.validUntil ? p.validUntil.toISOString().slice(0, 10) : null,
      viewCount: p.viewCount,
      lastViewedAt: p.lastViewedAt ? p.lastViewedAt.toISOString() : null,
      sentAt: p.sentAt ? p.sentAt.toISOString() : null,
      acceptedAt: p.acceptedAt ? p.acceptedAt.toISOString() : null,
      acceptedByName: p.acceptedByName,
      rejectionReason: p.rejectionReason,
      sentCommsCount: commCountByProposalId.get(p.id) ?? 0,
      createdAt: p.createdAt.toISOString(),
    };
  });

  const owners = members
    .filter((m) => m.status === "active")
    .map((m) => ({ userId: m.userId, name: m.name }));

  return (
    <ProposalsListClient
      proposals={rows}
      owners={owners}
      canManageTeam={can(ctx, "crm:manage-team")}
    />
  );
}
