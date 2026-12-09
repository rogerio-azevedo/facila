import Link from "next/link";
import { redirect } from "next/navigation";

import {
  CrmWorkspace,
  type CrmWorkspaceActivity,
  type CrmWorkspaceOpportunity,
} from "@/components/crm/crm-workspace";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { loadCrmMapData } from "@/server/crm/map-and-analytics";
import { listClientOptions } from "@/server/dal/clients";
import { listMembersWithUsers } from "@/server/dal/company-members";
import { requireCompanyContext } from "@/server/dal/context";
import { listCrmAccountsByIds } from "@/server/dal/crm-accounts";
import {
  listCrmActivities,
  listPendingCrmActivitiesByOpportunityIds,
} from "@/server/dal/crm-activities";
import { listCrmOpportunities } from "@/server/dal/crm-opportunities";
import { listLatestCrmProposalsByOpportunityIds } from "@/server/dal/crm-proposals";
import { can } from "@/server/policies";

type CrmPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CrmPage({ searchParams }: CrmPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    redirect(ctx.role === "technician" ? "/field" : "/dashboard");
  }

  const [params, bundle] = await Promise.all([
    searchParams,
    ensureCrmInitializedForCompany(ctx.companyId),
  ]);

  if (!bundle.settings.enabled) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="CRM Comercial"
          description="Módulo desativado nas configurações desta empresa."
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
            O módulo de CRM encontra-se desligado para esta empresa. Os dados comerciais e os
            clientes já vinculados no ERP permanecem preservados.
          </CardContent>
        </Card>
      </div>
    );
  }

  const rawView = typeof params.view === "string" ? params.view : "today";
  const initialView: "today" | "pipeline" | "list" | "map" =
    rawView === "pipeline" || rawView === "list" || rawView === "map" ? rawView : "today";

  const [opportunities, pendingActs, members, existingClients, mapData] = await Promise.all([
    listCrmOpportunities({ limit: 300 }),
    listCrmActivities({ status: "pending", limit: 150 }),
    listMembersWithUsers(ctx.companyId),
    listClientOptions(),
    loadCrmMapData(ctx),
  ]);

  const oppIds = opportunities.map((o) => o.id);
  const accountIds = [
    ...new Set([
      ...opportunities.map((o) => o.accountId),
      ...pendingActs.map((a) => a.accountId),
    ]),
  ];

  const [accounts, oppPendingActivities, latestProposals] = await Promise.all([
    listCrmAccountsByIds(accountIds),
    listPendingCrmActivitiesByOpportunityIds(oppIds),
    listLatestCrmProposalsByOpportunityIds(oppIds),
  ]);

  const accountById = new Map(accounts.map((a) => [a.id, a] as const));
  const memberNameById = new Map(
    members.map((m) => [m.userId, m.userName || m.userEmail] as const),
  );
  const oppById = new Map(opportunities.map((o) => [o.id, o] as const));

  const nextActByOppId = new Map<string, (typeof oppPendingActivities)[number]>();
  for (const act of oppPendingActivities) {
    if (act.opportunityId && !nextActByOppId.has(act.opportunityId)) {
      nextActByOppId.set(act.opportunityId, act);
    }
  }

  const latestProposalByOppId = new Map<string, (typeof latestProposals)[number]>();
  for (const prop of latestProposals) {
    if (!latestProposalByOppId.has(prop.opportunityId) && prop.status !== "superseded") {
      latestProposalByOppId.set(prop.opportunityId, prop);
    }
  }

  const oppDtos: CrmWorkspaceOpportunity[] = opportunities.map((o) => {
    const acc = accountById.get(o.accountId);
    const nextAct = nextActByOppId.get(o.id);
    const prop = latestProposalByOppId.get(o.id);
    return {
      id: o.id,
      pipelineId: o.pipelineId,
      stageId: o.stageId,
      accountId: o.accountId,
      accountName: acc?.name ?? "Conta",
      accountTradeName: acc?.tradeName ?? null,
      accountPhone: acc?.phone ?? null,
      accountEmail: acc?.email ?? null,
      accountDocument: acc?.normalizedDocument ?? null,
      accountClientId: acc?.clientId ?? null,
      ownerUserId: o.ownerUserId,
      ownerName: o.ownerUserId ? (memberNameById.get(o.ownerUserId) ?? null) : null,
      title: o.title,
      saleType: o.saleType,
      status: o.status,
      isInboxLead: o.isInboxLead,
      estimatedOneTimeAmount:
        o.estimatedOneTimeAmount !== null ? Number(o.estimatedOneTimeAmount) : null,
      estimatedMrrAmount: o.estimatedMrrAmount !== null ? Number(o.estimatedMrrAmount) : null,
      expectedCloseDate: o.expectedCloseDate ? o.expectedCloseDate.toISOString().slice(0, 10) : null,
      origin: o.origin,
      conversionStatus: o.conversionStatus,
      conversionPendingReason: o.conversionPendingReason,
      version: o.version,
      stageEnteredAt: o.stageEnteredAt.toISOString(),
      createdAt: o.createdAt.toISOString(),
      nextActivity: nextAct
        ? {
            id: nextAct.id,
            type: nextAct.type,
            title: nextAct.title,
            dueAt: nextAct.dueAt ? nextAct.dueAt.toISOString() : null,
          }
        : null,
      latestProposal: prop
        ? {
            code: prop.code,
            status: prop.status,
            viewCount: prop.viewCount,
            lastViewedAt: prop.lastViewedAt ? prop.lastViewedAt.toISOString() : null,
          }
        : null,
    };
  });

  const activityDtos: CrmWorkspaceActivity[] = pendingActs.map((a) => {
    const acc = accountById.get(a.accountId);
    const opp = a.opportunityId ? oppById.get(a.opportunityId) : undefined;
    return {
      id: a.id,
      accountId: a.accountId,
      accountName: acc?.tradeName || acc?.name || "Conta",
      accountPhone: acc?.phone ?? null,
      opportunityId: a.opportunityId,
      opportunityTitle: opp?.title ?? null,
      ownerUserId: a.ownerUserId,
      type: a.type,
      title: a.title,
      dueAt: a.dueAt ? a.dueAt.toISOString() : null,
    };
  });

  const owners = members
    .filter((m) => m.role !== "technician")
    .map((m) => ({ userId: m.userId, name: m.userName || m.userEmail }));

  return (
    <CrmWorkspace
      initialView={initialView}
      pipelines={bundle.pipelines.map((p) => ({ id: p.id, name: p.name, isDefault: p.isDefault }))}
      stages={bundle.stages.map((s) => ({
        id: s.id,
        pipelineId: s.pipelineId,
        name: s.name,
        kind: s.kind,
        position: s.position,
        probabilityPercent: s.probabilityPercent,
        rottingDays: s.rottingDays,
        colorToken: s.colorToken,
      }))}
      lossReasons={bundle.lossReasons
        .filter((r) => r.isActive)
        .map((r) => ({ id: r.id, name: r.name }))}
      opportunities={oppDtos}
      pendingActivities={activityDtos}
      owners={owners}
      existingClients={existingClients}
      mapData={mapData}
      canManageTeam={can(ctx, "crm:manage-team")}
      canManageSettings={can(ctx, "crm:settings:manage")}
      currentUserId={ctx.userId}
    />
  );
}
