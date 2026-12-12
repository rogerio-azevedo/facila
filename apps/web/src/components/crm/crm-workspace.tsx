"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  BarChart3Icon,
  CalendarClockIcon,
  CheckCircle2Icon,
  CheckIcon,
  EyeIcon,
  FileSpreadsheetIcon,
  FlameIcon,
  InboxIcon,
  KanbanIcon,
  ListIcon,
  MapIcon,
  MessageCircleIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  XCircleIcon,
} from "lucide-react";

import {
  moveOpportunityStageAction,
  updateOpportunityDetailsAction,
} from "@/actions/crm-opportunities";
import { CompleteAndFollowUpDialog } from "@/components/crm/activity-quick-bar";
import { QuickLeadDialog } from "@/components/crm/quick-lead-dialog";
import { LoseOpportunityDialog, WinOpportunityDialog } from "@/components/crm/win-lose-dialogs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildWhatsappUrl,
  classifyNextActionHealth,
  CRM_ACTIVITY_TYPE_LABELS,
  CRM_SALE_TYPE_LABELS,
  isDealRotting,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import type { CrmMapPin } from "@/server/crm/map-and-analytics";

const CrmMapView = dynamic(
  () => import("@/components/crm/crm-map-view").then((mod) => mod.CrmMapView),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-card text-sm text-muted-foreground">
        Carregando mapa de visitas...
      </div>
    ),
  },
);

export type CrmWorkspaceOpportunity = {
  id: string;
  pipelineId: string;
  stageId: string;
  accountId: string;
  accountName: string;
  accountTradeName: string | null;
  accountPhone: string | null;
  accountEmail: string | null;
  accountDocument: string | null;
  accountClientId: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  title: string;
  saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
  status: "open" | "won" | "lost";
  isInboxLead: boolean;
  estimatedOneTimeAmount: number | null;
  estimatedMrrAmount: number | null;
  expectedCloseDate: string | null;
  origin: string;
  conversionStatus: "none" | "pending_registration" | "linked";
  conversionPendingReason: string | null;
  version: number;
  stageEnteredAt: string;
  createdAt: string;
  nextActivity: {
    id: string;
    type: string;
    title: string;
    dueAt: string | null;
  } | null;
  latestProposal: {
    code: string;
    status: string;
    viewCount: number;
    lastViewedAt: string | null;
  } | null;
};

export type CrmWorkspaceActivity = {
  id: string;
  accountId: string;
  accountName: string;
  accountPhone: string | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
  ownerUserId: string | null;
  type: string;
  title: string;
  dueAt: string | null;
};

type CrmWorkspaceProps = {
  initialView: "today" | "pipeline" | "list" | "map";
  pipelines: Array<{ id: string; name: string; isDefault: boolean }>;
  stages: Array<{
    id: string;
    pipelineId: string;
    name: string;
    kind: "open" | "won" | "lost";
    position: number;
    probabilityPercent: number;
    rottingDays: number | null;
    colorToken: string;
  }>;
  lossReasons: Array<{ id: string; name: string }>;
  opportunities: CrmWorkspaceOpportunity[];
  pendingActivities: CrmWorkspaceActivity[];
  owners: Array<{ userId: string; name: string }>;
  existingClients: Array<{ id: string; name: string }>;
  mapData: { pins: CrmMapPin[]; missingCoords: CrmMapPin[] };
  canManageTeam: boolean;
  canManageSettings: boolean;
  currentUserId: string;
};

export function CrmWorkspace({
  initialView,
  pipelines,
  stages,
  lossReasons,
  opportunities,
  pendingActivities,
  owners,
  existingClients,
  mapData,
  canManageTeam,
  canManageSettings,
  currentUserId,
}: CrmWorkspaceProps) {
  const [view, setView] = useState<"today" | "pipeline" | "list" | "map">(initialView);
  const [selectedPipelineId, setSelectedPipelineId] = useState(
    pipelines.find((p) => p.isDefault)?.id ?? pipelines[0]?.id ?? "",
  );
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"open" | "won" | "lost" | "all">("open");
  const [onlyRotting, setOnlyRotting] = useState(false);
  const [onlyNoNextAction, setOnlyNoNextAction] = useState(false);
  const [draggedOppId, setDraggedOppId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isMoving, startMoveTransition] = useTransition();

  const [winTarget, setWinTarget] = useState<CrmWorkspaceOpportunity | null>(null);
  const [loseTarget, setLoseTarget] = useState<CrmWorkspaceOpportunity | null>(null);
  const [completeTarget, setCompleteTarget] = useState<{
    id: string;
    title: string;
    type: string;
    opportunityId?: string | null;
  } | null>(null);

  const stageById = useMemo(() => new Map(stages.map((s) => [s.id, s] as const)), [stages]);

  const activePipelineStages = useMemo(
    () =>
      stages
        .filter((s) => s.pipelineId === selectedPipelineId && s.kind === "open")
        .sort((a, b) => a.position - b.position),
    [stages, selectedPipelineId],
  );

  const filteredOpps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return opportunities.filter((opp) => {
      if (opp.pipelineId !== selectedPipelineId) return false;
      if (statusFilter !== "all" && opp.status !== statusFilter) return false;
      if (ownerFilter === "unassigned" && opp.ownerUserId !== null) return false;
      if (ownerFilter !== "all" && ownerFilter !== "unassigned" && opp.ownerUserId !== ownerFilter) {
        return false;
      }
      if (onlyNoNextAction && (opp.status !== "open" || opp.nextActivity !== null)) return false;
      if (onlyRotting) {
        const st = stageById.get(opp.stageId);
        const rot = isDealRotting({
          status: opp.status,
          stageEnteredAt: opp.stageEnteredAt,
          rottingDays: st?.rottingDays,
        });
        if (!rot.isRotting) return false;
      }
      if (q) {
        const hay = `${opp.title} ${opp.accountName} ${opp.accountTradeName ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    opportunities,
    selectedPipelineId,
    statusFilter,
    ownerFilter,
    onlyNoNextAction,
    onlyRotting,
    search,
    stageById,
  ]);

  const pipelineOpps = useMemo(
    () => filteredOpps.filter((o) => !o.isInboxLead && o.status === "open"),
    [filteredOpps],
  );

  const inboxLeads = useMemo(
    () => opportunities.filter((o) => o.status === "open" && o.isInboxLead),
    [opportunities],
  );

  // Meu Dia queues
  const todayBuckets = useMemo(() => {
    const overdue: CrmWorkspaceActivity[] = [];
    const dueToday: CrmWorkspaceActivity[] = [];
    const upcoming: CrmWorkspaceActivity[] = [];

    for (const act of pendingActivities) {
      if (ownerFilter !== "all" && ownerFilter !== "unassigned" && act.ownerUserId !== ownerFilter) {
        continue;
      }
      const health = classifyNextActionHealth(act.dueAt);
      if (health === "overdue") overdue.push(act);
      else if (health === "today") dueToday.push(act);
      else upcoming.push(act);
    }

    const noActionOpen = opportunities.filter(
      (o) =>
        o.status === "open" &&
        !o.isInboxLead &&
        !o.nextActivity &&
        (ownerFilter === "all" || o.ownerUserId === ownerFilter),
    );

    const viewedProposals = opportunities.filter(
      (o) =>
        o.status === "open" &&
        o.latestProposal &&
        (o.latestProposal.status === "viewed" || o.latestProposal.status === "accepted"),
    );

    const pendingRegistration = opportunities.filter(
      (o) => o.status === "won" && o.conversionStatus === "pending_registration",
    );

    return { overdue, dueToday, upcoming, noActionOpen, viewedProposals, pendingRegistration };
  }, [pendingActivities, opportunities, ownerFilter]);

  function handleDropOnStage(targetStageId: string) {
    setDragOverStageId(null);
    if (!draggedOppId) return;
    const opp = opportunities.find((o) => o.id === draggedOppId);
    setDraggedOppId(null);
    if (!opp || opp.stageId === targetStageId) return;

    setActionError(null);
    startMoveTransition(async () => {
      const res = await moveOpportunityStageAction({
        opportunityId: opp.id,
        targetStageId,
        version: opp.version,
      });
      if (!res.success) {
        setActionError(res.error);
      }
    });
  }

  function handlePromoteInbox(opp: CrmWorkspaceOpportunity) {
    setActionError(null);
    startMoveTransition(async () => {
      const res = await updateOpportunityDetailsAction(opp.id, opp.version, {
        isInboxLead: false,
        ownerUserId: opp.ownerUserId ?? currentUserId,
      });
      if (!res.success) setActionError(res.error);
    });
  }

  const totalOpenPipelineValue = useMemo(() => {
    let oneTime = 0;
    let mrr = 0;
    let weightedOneTime = 0;
    for (const opp of pipelineOpps) {
      const st = stageById.get(opp.stageId);
      const prob = (st?.probabilityPercent ?? 0) / 100;
      const ot = opp.estimatedOneTimeAmount ?? 0;
      oneTime += ot;
      weightedOneTime += ot * prob;
      mrr += opp.estimatedMrrAmount ?? 0;
    }
    return { oneTime, mrr, weightedOneTime };
  }, [pipelineOpps, stageById]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="CRM Comercial"
        description="Da entrada do lead até o faturamento no ERP — sem redigitação."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm/proposals" className="gap-1.5">
                <FileSpreadsheetIcon className="size-4" aria-hidden="true" />
                Propostas / Orçamentos
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm/analytics" className="gap-1.5">
                <BarChart3Icon className="size-4" aria-hidden="true" />
                Indicadores
              </Link>
            </Button>
            {canManageSettings ? (
              <Button size="sm" variant="outline" asChild>
                <Link href="/crm/settings" className="gap-1.5">
                  <SettingsIcon className="size-4" aria-hidden="true" />
                  Configurar
                </Link>
              </Button>
            ) : null}
            <QuickLeadDialog
              pipelines={pipelines}
              defaultPipelineId={selectedPipelineId}
              owners={owners}
              existingClients={existingClients}
              canChooseOwner={canManageTeam}
              currentUserId={currentUserId}
            />
          </div>
        }
      />

      {/* Navegação de visões + Filtros compartilhados */}
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-muted/60 p-1">
          {(
            [
              {
                id: "today",
                label: "Meu Dia",
                icon: CalendarClockIcon,
                badge: todayBuckets.overdue.length + todayBuckets.dueToday.length,
              },
              {
                id: "pipeline",
                label: "Funil",
                icon: KanbanIcon,
                badge: pipelineOpps.length,
              },
              {
                id: "list",
                label: "Lista & Inbox",
                icon: ListIcon,
                badge: inboxLeads.length > 0 ? inboxLeads.length : undefined,
              },
              {
                id: "map",
                label: "Mapa",
                icon: MapIcon,
                badge: mapData.pins.length > 0 ? mapData.pins.length : undefined,
              },
            ] as const
          ).map((tab) => {
            const active = view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setView(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <tab.icon className="size-3.5" aria-hidden="true" />
                {tab.label}
                {tab.badge !== undefined && tab.badge > 0 ? (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-background text-foreground"
                    }`}
                  >
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {view !== "map" ? (
            <div className="relative min-w-44 flex-1 sm:flex-initial">
              <SearchIcon className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar negócio ou empresa..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          ) : null}

          {pipelines.length > 1 && view !== "map" ? (
            <Select value={selectedPipelineId} onValueChange={setSelectedPipelineId}>
              <SelectTrigger className="h-8 w-40 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pipelines.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {canManageTeam && view !== "map" ? (
            <Select value={ownerFilter} onValueChange={setOwnerFilter}>
              <SelectTrigger className="h-8 w-40 text-xs">
                <SelectValue placeholder="Responsável" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toda a equipe</SelectItem>
                <SelectItem value="unassigned">Sem responsável</SelectItem>
                {owners.map((o) => (
                  <SelectItem key={o.userId} value={o.userId}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {view === "pipeline" || view === "list" ? (
            <>
              <button
                type="button"
                onClick={() => setOnlyRotting((prev) => !prev)}
                className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition ${
                  onlyRotting
                    ? "border-warning bg-warning-soft text-warning"
                    : "bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                <FlameIcon className="size-3.5" />
                Parados
              </button>
              <button
                type="button"
                onClick={() => setOnlyNoNextAction((prev) => !prev)}
                className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition ${
                  onlyNoNextAction
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                <AlertTriangleIcon className="size-3.5" />
                Sem próxima ação
              </button>
            </>
          ) : null}
        </div>
      </div>

      {actionError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-medium text-destructive">
          {actionError}
        </div>
      ) : null}

      {/* ================= VIEW 1: MEU DIA (Activity-Based Selling) ================= */}
      {view === "today" ? (
        <div className="space-y-4">
          {/* KPIs rápidos do dia */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Atrasadas / Hoje
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                  <span className={todayBuckets.overdue.length > 0 ? "text-destructive" : ""}>
                    {todayBuckets.overdue.length}
                  </span>
                  <span className="mx-1.5 text-muted-foreground/50">/</span>
                  <span className="text-primary">{todayBuckets.dueToday.length}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Atividades aguardando execução imediata
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Funil Ativo (Ponderado)
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-primary">
                  {formatCurrency(totalOpenPipelineValue.weightedOneTime)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Bruto {formatCurrency(totalOpenPipelineValue.oneTime)} · MRR{" "}
                  {formatCurrency(totalOpenPipelineValue.mrr)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Sem Próxima Ação
                </p>
                <p
                  className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                    todayBuckets.noActionOpen.length > 0 ? "text-warning" : "text-success"
                  }`}
                >
                  {todayBuckets.noActionOpen.length}
                </p>
                <p className="text-xs text-muted-foreground">
                  Negócios abertos sem tarefa agendada
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Inbox &amp; Pendências ERP
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
                  {inboxLeads.length}
                  <span className="mx-1.5 text-muted-foreground/50">·</span>
                  <span
                    className={
                      todayBuckets.pendingRegistration.length > 0 ? "text-warning" : "text-success"
                    }
                  >
                    {todayBuckets.pendingRegistration.length}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Leads na triagem · Vendas aguardando CNPJ
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Alertas quentes: Propostas visualizadas/aprovadas & Cadastro pendente */}
          {todayBuckets.viewedProposals.length > 0 || todayBuckets.pendingRegistration.length > 0 ? (
            <div className="grid gap-3 lg:grid-cols-2">
              {todayBuckets.viewedProposals.length > 0 ? (
                <Card className="border-primary/30 bg-accent/25">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm text-navy">
                      <EyeIcon className="size-4 text-primary" />
                      Propostas Quentes (Abertas ou Aprovadas pelo Cliente)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {todayBuckets.viewedProposals.map((opp) => (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/crm/opportunities/${opp.id}`}
                            className="font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {opp.title}
                          </Link>
                          <p className="text-[11px] text-muted-foreground">
                            {opp.accountTradeName || opp.accountName} · {opp.latestProposal?.code} ·{" "}
                            {opp.latestProposal?.status === "accepted" ? (
                              <strong className="text-success">Aprovada pelo cliente!</strong>
                            ) : (
                              <span>Visualizada {opp.latestProposal?.viewCount}x</span>
                            )}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" className="h-7 shrink-0 text-xs" asChild>
                          <Link href={`/crm/opportunities/${opp.id}`}>Abrir</Link>
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              {todayBuckets.pendingRegistration.length > 0 ? (
                <Card className="border-warning/30 bg-warning-soft/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm text-warning">
                      <AlertTriangleIcon className="size-4" />
                      Vendas Ganhas · Cadastro Pendente no ERP
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {todayBuckets.pendingRegistration.map((opp) => (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/crm/opportunities/${opp.id}`}
                            className="font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {opp.title}
                          </Link>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {opp.conversionPendingReason || "Falta CPF/CNPJ para vincular cliente."}
                          </p>
                        </div>
                        <Button size="sm" className="h-7 shrink-0 text-xs" asChild>
                          <Link href={`/crm/opportunities/${opp.id}`}>Resolver</Link>
                        </Button>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Coluna Principal: Fila de Atividades (Atrasadas + Hoje) */}
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">O que fazer agora</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {[
                  {
                    label: "Atrasadas",
                    items: todayBuckets.overdue,
                    tone: "border-destructive/30 bg-destructive/5",
                    badgeTone: "bg-destructive/15 text-destructive",
                  },
                  {
                    label: "Para hoje",
                    items: todayBuckets.dueToday,
                    tone: "border-primary/25 bg-accent/30",
                    badgeTone: "bg-primary/15 text-primary",
                  },
                  {
                    label: "Próximos dias",
                    items: todayBuckets.upcoming.slice(0, 8),
                    tone: "border-border bg-muted/20",
                    badgeTone: "bg-muted text-muted-foreground",
                  },
                ].map((section) => (
                  <div key={section.label} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${section.badgeTone}`}
                      >
                        {section.label} ({section.items.length})
                      </span>
                    </div>
                    {section.items.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Nenhuma atividade nesta fila.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {section.items.map((act) => {
                          const waHref = buildWhatsappUrl(act.accountPhone);
                          return (
                            <div
                              key={act.id}
                              className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-xs ${section.tone}`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground border">
                                    {CRM_ACTIVITY_TYPE_LABELS[
                                      act.type as keyof typeof CRM_ACTIVITY_TYPE_LABELS
                                    ] ?? act.type}
                                  </span>
                                  <span className="truncate font-semibold text-foreground">
                                    {act.title}
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                  {act.opportunityId ? (
                                    <Link
                                      href={`/crm/opportunities/${act.opportunityId}`}
                                      className="font-medium text-primary hover:underline"
                                    >
                                      {act.opportunityTitle}
                                    </Link>
                                  ) : null}
                                  {act.opportunityId ? " · " : ""}
                                  <Link
                                    href={`/crm/accounts/${act.accountId}`}
                                    className="hover:underline"
                                  >
                                    {act.accountName}
                                  </Link>
                                  {act.dueAt
                                    ? ` · ${new Intl.DateTimeFormat("pt-BR", {
                                        dateStyle: "short",
                                        timeStyle: "short",
                                      }).format(new Date(act.dueAt))}`
                                    : ""}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {waHref ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-7 bg-card px-2 text-xs"
                                    asChild
                                  >
                                    <a href={waHref} target="_blank" rel="noopener noreferrer">
                                      <MessageCircleIcon className="size-3.5 text-success" />
                                    </a>
                                  </Button>
                                ) : null}
                                <Button
                                  size="sm"
                                  variant="default"
                                  className="h-7 gap-1 px-2.5 text-xs"
                                  onClick={() =>
                                    setCompleteTarget({
                                      id: act.id,
                                      title: act.title,
                                      type: act.type,
                                      opportunityId: act.opportunityId,
                                    })
                                  }
                                >
                                  <CheckIcon className="size-3" />
                                  Concluir
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Coluna Lateral: Negócios sem Próxima Ação + Inbox */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <AlertTriangleIcon className="size-4 text-warning" />
                    Negócios sem próxima ação ({todayBuckets.noActionOpen.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {todayBuckets.noActionOpen.length === 0 ? (
                    <p className="text-xs text-success">
                      Excelente! Todos os negócios abertos têm próximo passo agendado.
                    </p>
                  ) : (
                    todayBuckets.noActionOpen.slice(0, 8).map((opp) => (
                      <Link
                        key={opp.id}
                        href={`/crm/opportunities/${opp.id}`}
                        className="block rounded-md border bg-muted/20 px-3 py-2 text-xs transition hover:border-primary/40 hover:bg-accent/30"
                      >
                        <p className="truncate font-semibold text-foreground">{opp.title}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {opp.accountTradeName || opp.accountName}
                        </p>
                      </Link>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-1.5 text-sm">
                    <InboxIcon className="size-4 text-primary" />
                    Inbox de Triagem ({inboxLeads.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {inboxLeads.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Nenhum lead aguardando triagem na Inbox.
                    </p>
                  ) : (
                    inboxLeads.slice(0, 6).map((opp) => (
                      <div
                        key={opp.id}
                        className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/crm/opportunities/${opp.id}`}
                            className="block truncate font-semibold text-foreground hover:text-primary"
                          >
                            {opp.accountTradeName || opp.accountName}
                          </Link>
                          <p className="truncate text-[11px] text-muted-foreground">{opp.title}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 shrink-0 text-[11px]"
                          disabled={isMoving}
                          onClick={() => handlePromoteInbox(opp)}
                        >
                          Qualificar →
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      ) : null}

      {/* ================= VIEW 2: FUNIL KANBAN ================= */}
      {view === "pipeline" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Arraste os cards entre etapas abertas. Para <strong>Ganhar</strong> ou{" "}
              <strong>Perder</strong>, use os botões de confirmação no card ou na negociação.
            </span>
            <span className="font-mono font-semibold text-foreground">
              {pipelineOpps.length} negócio(s) · {formatCurrency(totalOpenPipelineValue.oneTime)} avulso
              {totalOpenPipelineValue.mrr > 0
                ? ` + ${formatCurrency(totalOpenPipelineValue.mrr)}/mês`
                : ""}
            </span>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-3">
            {activePipelineStages.map((stage) => {
              const stageOpps = pipelineOpps.filter((o) => o.stageId === stage.id);
              const stageGross = stageOpps.reduce(
                (acc, o) => acc + (o.estimatedOneTimeAmount ?? 0),
                0,
              );
              const stageMrr = stageOpps.reduce((acc, o) => acc + (o.estimatedMrrAmount ?? 0), 0);
              const isDropActive = dragOverStageId === stage.id;

              return (
                <div
                  key={stage.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverStageId(stage.id);
                  }}
                  onDragLeave={() => setDragOverStageId(null)}
                  onDrop={() => handleDropOnStage(stage.id)}
                  className={`flex w-76 shrink-0 flex-col rounded-lg border transition ${
                    isDropActive
                      ? "border-primary bg-accent/40 ring-2 ring-primary/30"
                      : "bg-muted/35"
                  }`}
                >
                  {/* Header da coluna */}
                  <div className="border-b bg-card/90 px-3 py-2.5 rounded-t-lg">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="truncate text-xs font-bold uppercase tracking-wide text-navy">
                        {stage.name}
                      </h2>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                        {stageOpps.length}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="font-mono font-medium tabular-nums">
                        {formatCurrency(stageGross)}
                        {stageMrr > 0 ? ` · +${formatCurrency(stageMrr)}/m` : ""}
                      </span>
                      <span>{stage.probabilityPercent}% prob.</span>
                    </div>
                  </div>

                  {/* Cards */}
                  <div className="flex-1 space-y-2 p-2 min-h-[280px]">
                    {stageOpps.length === 0 ? (
                      <div className="flex h-24 items-center justify-center rounded-md border border-dashed text-[11px] text-muted-foreground">
                        Solte um negócio aqui
                      </div>
                    ) : (
                      stageOpps.map((opp) => {
                        const health = classifyNextActionHealth(opp.nextActivity?.dueAt);
                        const rot = isDealRotting({
                          status: opp.status,
                          stageEnteredAt: opp.stageEnteredAt,
                          rottingDays: stage.rottingDays,
                        });

                        const healthDot =
                          health === "overdue"
                            ? "bg-destructive"
                            : health === "today"
                              ? "bg-warning"
                              : health === "upcoming"
                                ? "bg-success"
                                : "bg-muted-foreground/40";

                        return (
                          <div
                            key={opp.id}
                            draggable
                            onDragStart={() => setDraggedOppId(opp.id)}
                            onDragEnd={() => {
                              setDraggedOppId(null);
                              setDragOverStageId(null);
                            }}
                            className={`cursor-grab active:cursor-grabbing rounded-lg border bg-card p-3 shadow-2xs transition hover:border-primary/50 ${
                              rot.isRotting ? "border-warning/70 bg-warning-soft/20" : ""
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                href={`/crm/opportunities/${opp.id}`}
                                className="line-clamp-2 text-xs font-semibold text-foreground hover:text-primary hover:underline"
                              >
                                {opp.title}
                              </Link>
                              {rot.isRotting ? (
                                <span
                                  title={`Parado há ${rot.daysInStage} dia(s) nesta etapa`}
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning"
                                >
                                  <FlameIcon className="size-2.5" />
                                  {rot.daysInStage}d
                                </span>
                              ) : null}
                            </div>

                            <Link
                              href={`/crm/accounts/${opp.accountId}`}
                              className="mt-0.5 block truncate text-[11px] text-muted-foreground hover:underline"
                            >
                              {opp.accountTradeName || opp.accountName}
                            </Link>

                            {/* Valores */}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {opp.estimatedOneTimeAmount ? (
                                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground">
                                  {formatCurrency(opp.estimatedOneTimeAmount)}
                                </span>
                              ) : null}
                              {opp.estimatedMrrAmount ? (
                                <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-primary">
                                  {formatCurrency(opp.estimatedMrrAmount)}/mês
                                </span>
                              ) : null}
                              {opp.latestProposal?.status === "accepted" ? (
                                <span className="rounded bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success">
                                  Proposta aprovada
                                </span>
                              ) : opp.latestProposal?.status === "viewed" ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-sky/40 px-1.5 py-0.5 text-[10px] font-semibold text-navy">
                                  <EyeIcon className="size-2.5" />
                                  Viu {opp.latestProposal.viewCount}x
                                </span>
                              ) : null}
                            </div>

                            {/* Semáforo de próxima ação */}
                            <div className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2 text-[11px]">
                              <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                                <span
                                  className={`size-2 shrink-0 rounded-full ${healthDot}`}
                                  aria-hidden="true"
                                />
                                <span className="truncate">
                                  {opp.nextActivity
                                    ? opp.nextActivity.title
                                    : "Sem próxima ação"}
                                </span>
                              </span>

                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  title="Marcar como Ganho"
                                  onClick={() => setWinTarget(opp)}
                                  className="rounded p-1 text-success hover:bg-success-soft"
                                >
                                  <CheckCircle2Icon className="size-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Marcar como Perdido"
                                  onClick={() => setLoseTarget(opp)}
                                  className="rounded p-1 text-destructive hover:bg-destructive/10"
                                >
                                  <XCircleIcon className="size-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* ================= VIEW 3: LISTA & INBOX (Acessível / Mobile-First) ================= */}
      {view === "list" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "open", label: "Em aberto" },
                { id: "won", label: "Ganhos" },
                { id: "lost", label: "Perdidos" },
                { id: "all", label: "Todos" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  statusFilter === opt.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Card>
            <CardContent className="p-0">
              {filteredOpps.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  Nenhuma negociação encontrada com os filtros atuais.
                </div>
              ) : (
                <div className="divide-y">
                  {filteredOpps.map((opp) => {
                    const st = stageById.get(opp.stageId);
                    const waHref = buildWhatsappUrl(opp.accountPhone);
                    return (
                      <div
                        key={opp.id}
                        className="flex flex-col gap-2 p-3.5 transition hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/crm/opportunities/${opp.id}`}
                              className="font-semibold text-sm text-foreground hover:text-primary hover:underline"
                            >
                              {opp.title}
                            </Link>
                            {opp.isInboxLead ? (
                              <span className="rounded-full bg-sky/50 px-2 py-0.5 text-[10px] font-semibold text-navy">
                                Inbox
                              </span>
                            ) : null}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                opp.status === "won"
                                  ? "bg-success-soft text-success"
                                  : opp.status === "lost"
                                    ? "bg-destructive/10 text-destructive"
                                    : "bg-muted text-foreground"
                              }`}
                            >
                              {st?.name ?? opp.status}
                            </span>
                            {opp.status === "won" &&
                            opp.conversionStatus === "pending_registration" ? (
                              <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                                Cadastro pendente
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            <Link
                              href={`/crm/accounts/${opp.accountId}`}
                              className="font-medium hover:underline"
                            >
                              {opp.accountTradeName || opp.accountName}
                            </Link>{" "}
                            · {CRM_SALE_TYPE_LABELS[opp.saleType]}
                            {opp.ownerName ? ` · Resp.: ${opp.ownerName}` : " · Sem responsável"}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <div className="text-right font-mono text-xs tabular-nums">
                            {opp.estimatedOneTimeAmount ? (
                              <p className="font-semibold text-foreground">
                                {formatCurrency(opp.estimatedOneTimeAmount)}
                              </p>
                            ) : null}
                            {opp.estimatedMrrAmount ? (
                              <p className="text-primary">
                                {formatCurrency(opp.estimatedMrrAmount)}/mês
                              </p>
                            ) : null}
                          </div>

                          {waHref ? (
                            <Button size="sm" variant="outline" className="h-7 px-2" asChild>
                              <a href={waHref} target="_blank" rel="noopener noreferrer">
                                <MessageCircleIcon className="size-3.5 text-success" />
                              </a>
                            </Button>
                          ) : null}

                          {opp.isInboxLead && opp.status === "open" ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              className="h-7 text-xs"
                              onClick={() => handlePromoteInbox(opp)}
                            >
                              <SparklesIcon className="mr-1 size-3" />
                              Mover ao Funil
                            </Button>
                          ) : null}

                          <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                            <Link href={`/crm/opportunities/${opp.id}`}>Detalhes</Link>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ================= VIEW 4: MAPA DE VISITAS ================= */}
      {view === "map" ? (
        <CrmMapView pins={mapData.pins} missingCoords={mapData.missingCoords} />
      ) : null}

      {/* Modais explícitos */}
      {winTarget ? (
        <WinOpportunityDialog
          open={Boolean(winTarget)}
          onOpenChange={(open) => !open && setWinTarget(null)}
          opportunity={{
            id: winTarget.id,
            title: winTarget.title,
            version: winTarget.version,
            saleType: winTarget.saleType,
          }}
          account={{
            name: winTarget.accountName,
            tradeName: winTarget.accountTradeName,
            normalizedDocument: winTarget.accountDocument,
            clientId: winTarget.accountClientId,
            email: winTarget.accountEmail,
            phone: winTarget.accountPhone,
          }}
        />
      ) : null}

      {loseTarget ? (
        <LoseOpportunityDialog
          open={Boolean(loseTarget)}
          onOpenChange={(open) => !open && setLoseTarget(null)}
          opportunity={{
            id: loseTarget.id,
            title: loseTarget.title,
            version: loseTarget.version,
          }}
          lossReasons={lossReasons}
        />
      ) : null}

      <CompleteAndFollowUpDialog
        activity={completeTarget}
        onClose={() => setCompleteTarget(null)}
      />
    </div>
  );
}
