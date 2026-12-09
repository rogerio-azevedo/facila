"use client";

import {
  canTransitionServiceOrder,
  type ServiceOrderPriority,
  type ServiceOrderSegmentPack,
  type ServiceOrderStatus,
} from "@facila/shared";
import {
  AlertTriangleIcon,
  BarChart3Icon,
  CalendarClockIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  ClockIcon,
  KanbanIcon,
  ListIcon,
  MapIcon,
  PlusIcon,
  RefreshCcwIcon,
  SearchIcon,
  Settings2Icon,
  SparklesIcon,
  UserIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { installSegmentPackAction } from "@/actions/service-order-types";
import {
  createServiceOrderAction,
  transitionServiceOrderAction,
  updateServiceOrderScheduleAction,
} from "@/actions/service-orders";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format-currency";
import {
  computeSlaState,
  SEGMENT_PACK_DEFINITIONS,
  serviceOrderPriorityClasses,
  serviceOrderPriorityLabels,
  serviceOrderStatusBadgeClasses,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";
import type { ServiceOrderListQuery } from "@/schemas/service-orders";

const ServiceOrdersMap = dynamic(
  () => import("./service-orders-map").then((m) => m.ServiceOrdersMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[540px] items-center justify-center rounded-lg border bg-card text-sm text-muted-foreground">
        Carregando mapa operacional Mapbox...
      </div>
    ),
  },
);

export type ServiceOrderRowDTO = {
  id: string;
  code: string;
  title: string;
  status: ServiceOrderStatus;
  priority: ServiceOrderPriority;
  clientId: string;
  clientName: string;
  typeId: string | null;
  typeName: string | null;
  typeColor: string;
  contractId: string | null;
  assignedTechnicianId: string | null;
  technicianName: string | null;
  slaResolutionDueAt: string | null;
  scheduledStartAt: string | null;
  estimatedDurationMinutes: number;
  reworkOfServiceOrderId: string | null;
  publicToken: string;
  billableTotal: number;
  cityLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
};

type ServiceOrdersWorkspaceProps = {
  orders: ServiceOrderRowDTO[];
  total: number;
  query: ServiceOrderListQuery;
  types: Array<{
    id: string;
    name: string;
    category: string;
    defaultSlaResponseHours: number;
    defaultSlaResolutionHours: number;
    defaultDurationMinutes: number;
    requiresQuoteApproval: boolean;
    hasChecklist: boolean;
  }>;
  clients: Array<{ id: string; name: string }>;
  technicians: Array<{ userId: string; name: string }>;
  contracts: Array<{ id: string; clientId: string; name: string }>;
  assets: Array<{ id: string; clientId: string | null; name: string; serialNumber: string | null }>;
};

const KANBAN_COLUMNS: Array<{
  key: string;
  label: string;
  targetStatus: ServiceOrderStatus;
  statuses: ServiceOrderStatus[];
  showSum?: boolean;
}> = [
  { key: "open", label: "Triagem", targetStatus: "open", statuses: ["open"] },
  {
    key: "quote",
    label: "Orçamento",
    targetStatus: "quote_pending",
    statuses: ["quote_pending"],
    showSum: true,
  },
  {
    key: "scheduled",
    label: "Agendadas",
    targetStatus: "scheduled",
    statuses: ["scheduled"],
  },
  {
    key: "field",
    label: "Em Campo",
    targetStatus: "in_progress",
    statuses: ["en_route", "in_progress"],
  },
  {
    key: "pending",
    label: "Pendentes",
    targetStatus: "awaiting_parts",
    statuses: ["awaiting_parts", "awaiting_approval"],
  },
  {
    key: "completed",
    label: "Concluídas",
    targetStatus: "completed",
    statuses: ["completed"],
    showSum: true,
  },
];

const TIMELINE_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

export function ServiceOrdersWorkspace({
  orders,
  total,
  query,
  types,
  clients,
  technicians,
  contracts,
  assets,
}: ServiceOrdersWorkspaceProps) {
  const router = useRouter();
  const [view, setView] = useState<ServiceOrderListQuery["view"]>(query.view);
  const [searchText, setSearchText] = useState(query.q);
  const [statusFilter, setStatusFilter] = useState<string>(query.status);
  const [priorityFilter, setPriorityFilter] = useState<string>(query.priority);
  const [techFilter, setTechFilter] = useState<string>(query.technicianId || "all");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // Drag & Drop state (Kanban)
  const [draggingOrderId, setDraggingOrderId] = useState<string | null>(null);

  // Timeline day state
  const [timelineDate, setTimelineDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [scheduleDialogOrder, setScheduleDialogOrder] = useState<ServiceOrderRowDTO | null>(null);
  const [schedTechId, setSchedTechId] = useState("");
  const [schedDateTime, setSchedDateTime] = useState("");

  // Quick Create Dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [contractId, setContractId] = useState("");
  const [assetId, setAssetId] = useState("");
  const [typeId, setTypeId] = useState(types[0]?.id ?? "");
  const [assignedTechnicianId, setAssignedTechnicianId] = useState("");
  const [priority, setPriority] = useState<ServiceOrderPriority>("normal");
  const [scheduledStartAt, setScheduledStartAt] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const clientContracts = useMemo(
    () => contracts.filter((c) => c.clientId === clientId),
    [contracts, clientId],
  );
  const clientAssets = useMemo(
    () => assets.filter((a) => a.clientId === clientId),
    [assets, clientId],
  );
  const selectedType = useMemo(
    () => types.find((t) => t.id === typeId),
    [types, typeId],
  );

  // KPIs
  const openCount = orders.filter(
    (o) => !["completed", "invoiced", "canceled"].includes(o.status),
  ).length;
  const quoteCount = orders.filter(
    (o) => o.status === "quote_pending" || o.status === "awaiting_approval",
  ).length;
  const breachedSlaCount = orders.filter(
    (o) => computeSlaState(o.slaResolutionDueAt, o.status) === "breached",
  ).length;
  const fieldCount = orders.filter(
    (o) => o.status === "en_route" || o.status === "in_progress",
  ).length;

  function applyFilters(
    nextView: ServiceOrderListQuery["view"],
    nextQ: string,
    nextStatus: string,
    nextPriority: string,
    nextTech: string,
  ) {
    const params = new URLSearchParams();
    if (nextView !== "list") params.set("view", nextView);
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextStatus !== "all") params.set("status", nextStatus);
    if (nextPriority !== "all") params.set("priority", nextPriority);
    if (nextTech !== "all") params.set("technicianId", nextTech);
    const qs = params.toString();
    router.push(qs ? `/service-orders?${qs}` : "/service-orders");
  }

  function handleViewSwitch(nextView: ServiceOrderListQuery["view"]) {
    setView(nextView);
    applyFilters(nextView, searchText, statusFilter, priorityFilter, techFilter);
  }

  function handleInstallPack(packKey: ServiceOrderSegmentPack) {
    setFeedback(null);
    startTransition(async () => {
      const res = await installSegmentPackAction(packKey);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({
          kind: "success",
          text: "Pack de segmento instalado! Tipos de OS e checklists condicionais já estão prontos.",
        });
        router.refresh();
      }
    });
  }

  function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    startTransition(async () => {
      const res = await createServiceOrderAction({
        title,
        description: description || null,
        clientId,
        contractId: contractId || null,
        primaryAssetUnitId: assetId || null,
        typeId: typeId || null,
        assignedTechnicianId: assignedTechnicianId || null,
        priority,
        scheduledStartAt: scheduledStartAt ? new Date(scheduledStartAt).toISOString() : null,
        estimatedDurationMinutes: selectedType?.defaultDurationMinutes ?? 60,
      });

      if (res.error) {
        setCreateError(res.error);
        return;
      }

      setCreateOpen(false);
      setTitle("");
      setDescription("");
      if (res.id) {
        router.push(`/service-orders/${res.id}`);
      } else {
        router.refresh();
      }
    });
  }

  function handleKanbanDrop(targetStatus: ServiceOrderStatus) {
    if (!draggingOrderId) return;
    const order = orders.find((o) => o.id === draggingOrderId);
    setDraggingOrderId(null);
    if (!order || order.status === targetStatus) return;

    if (!canTransitionServiceOrder(order.status, targetStatus)) {
      setFeedback({
        kind: "error",
        text: `Transição direta não permitida: ${serviceOrderStatusLabels[order.status]} → ${serviceOrderStatusLabels[targetStatus]}.`,
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await transitionServiceOrderAction({
        serviceOrderId: order.id,
        nextStatus: targetStatus,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        router.refresh();
      }
    });
  }

  function shiftTimelineDay(deltaDays: number) {
    const base = new Date(`${timelineDate}T12:00:00Z`);
    base.setUTCDate(base.getUTCDate() + deltaDays);
    setTimelineDate(base.toISOString().slice(0, 10));
  }

  function openScheduleDialog(order: ServiceOrderRowDTO) {
    setScheduleDialogOrder(order);
    setSchedTechId(order.assignedTechnicianId ?? "");
    if (order.scheduledStartAt) {
      const d = new Date(order.scheduledStartAt);
      const localIso = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 16);
      setSchedDateTime(localIso);
    } else {
      setSchedDateTime(`${timelineDate}T09:00`);
    }
  }

  function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!scheduleDialogOrder) return;
    startTransition(async () => {
      const res = await updateServiceOrderScheduleAction({
        serviceOrderId: scheduleDialogOrder.id,
        assignedTechnicianId: schedTechId || null,
        scheduledStartAt: schedDateTime ? new Date(schedDateTime).toISOString() : null,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setScheduleDialogOrder(null);
        setFeedback({ kind: "success", text: "Agendamento atualizado!" });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ordens de Serviço"
        description="Central operacional em 4 visões: triagem, orçamentos, despacho em campo e mapa Mapbox."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/service-orders/analytics">
                <BarChart3Icon className="h-4 w-4 text-primary" />
                BI &amp; Rentabilidade
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/service-orders/preventive">
                <CalendarClockIcon className="h-4 w-4 text-primary" />
                Preventivas
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/service-orders/settings">
                <Settings2Icon className="h-4 w-4" />
                Tipos &amp; Checklists
              </Link>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
              disabled={clients.length === 0}
              className="gap-1.5"
            >
              <PlusIcon className="h-4 w-4" />
              Nova OS
            </Button>
          </div>
        }
      />

      {/* Onboarding 1-clique de Packs de Segmento */}
      {types.length === 0 ? (
        <Card className="border-primary/40 bg-sky/15">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-navy">
              <SparklesIcon className="h-5 w-5 text-primary" />
              Configure sua operação em 1 clique — Escolha seu segmento
            </CardTitle>
            <CardDescription>
              Instale um pack pronto com Tipos de OS, SLAs recomendados e Checklists condicionais (100% editáveis depois).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
            {SEGMENT_PACK_DEFINITIONS.map((pack) => (
              <div
                key={pack.key}
                className="flex flex-col justify-between rounded-lg border bg-card p-3.5"
              >
                <div>
                  <p className="text-sm font-semibold text-foreground">{pack.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{pack.subtitle}</p>
                </div>
                <Button
                  size="sm"
                  variant={pack.key === "security_monitoring" ? "default" : "outline"}
                  className="mt-3 w-full"
                  disabled={isPending}
                  onClick={() => handleInstallPack(pack.key)}
                >
                  Instalar pack
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">OS em aberto</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{openCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Aguardando aprovação</p>
            <p className="mt-1 text-2xl font-bold text-warning">{quoteCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Técnicos em campo agora</p>
            <p className="mt-1 text-2xl font-bold text-primary">{fieldCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">SLA estourado</p>
            <p
              className={`mt-1 text-2xl font-bold ${
                breachedSlaCount > 0 ? "text-destructive" : "text-foreground"
              }`}
            >
              {breachedSlaCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {feedback ? (
        <div
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.kind === "success"
              ? "border-primary/30 bg-sky/25 text-navy"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Barra de Filtros + Seletor de 4 Visões */}
      <Card>
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border bg-muted/40 p-1">
              {(
                [
                  { id: "list", label: "Lista", icon: ListIcon },
                  { id: "kanban", label: "Kanban", icon: KanbanIcon },
                  { id: "timeline", label: "Agenda", icon: CalendarDaysIcon },
                  { id: "map", label: "Mapa", icon: MapIcon },
                ] as const
              ).map((tab) => {
                const active = view === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleViewSwitch(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <tab.icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <span className="text-xs text-muted-foreground">
              {total} {total === 1 ? "ordem exibida" : "ordens exibidas"}
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters(view, searchText, statusFilter, priorityFilter, techFilter);
            }}
            className="flex flex-col gap-2 md:flex-row md:items-center"
          >
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar por código OS-0001, título ou referência..."
                className="pl-9"
              />
            </div>

            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                applyFilters(view, searchText, v, priorityFilter, techFilter);
              }}
            >
              <SelectTrigger className="w-full md:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                {Object.entries(serviceOrderStatusLabels).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={priorityFilter}
              onValueChange={(v) => {
                setPriorityFilter(v);
                applyFilters(view, searchText, statusFilter, v, techFilter);
              }}
            >
              <SelectTrigger className="w-full md:w-36">
                <SelectValue placeholder="Prioridade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas prioridades</SelectItem>
                {Object.entries(serviceOrderPriorityLabels).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={techFilter}
              onValueChange={(v) => {
                setTechFilter(v);
                applyFilters(view, searchText, statusFilter, priorityFilter, v);
              }}
            >
              <SelectTrigger className="w-full md:w-44">
                <SelectValue placeholder="Técnico" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos técnicos</SelectItem>
                <SelectItem value="unassigned">Não atribuídas</SelectItem>
                {technicians.map((t) => (
                  <SelectItem key={t.userId} value={t.userId}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button type="submit" variant="secondary">
              Filtrar
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* VISÃO 1: LISTA INTELIGENTE */}
      {view === "list" ? (
        <Card>
          <CardContent className="p-0">
            {orders.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
                <ClipboardListIcon className="h-10 w-10 text-muted-foreground/50" />
                <p className="text-sm font-medium text-foreground">
                  Nenhuma Ordem de Serviço encontrada
                </p>
                <p className="max-w-md text-xs text-muted-foreground">
                  Abra sua primeira OS em 15 segundos com SLA, checklist dinâmico e Link Mágico para o cliente.
                </p>
                {clients.length > 0 ? (
                  <Button
                    size="sm"
                    onClick={() => setCreateOpen(true)}
                    className="mt-2 gap-1.5"
                  >
                    <PlusIcon className="h-4 w-4" />
                    Abrir primeira OS
                  </Button>
                ) : null}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>OS / Assunto</TableHead>
                    <TableHead>Cliente / Local</TableHead>
                    <TableHead>Técnico / Agenda</TableHead>
                    <TableHead>SLA</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Faturável</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((order) => {
                    const sla = computeSlaState(order.slaResolutionDueAt, order.status);
                    return (
                      <TableRow key={order.id} className="hover:bg-muted/30">
                        <TableCell>
                          <Link
                            href={`/service-orders/${order.id}`}
                            className="group block space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-navy group-hover:text-primary">
                                {order.code}
                              </span>
                              <span className="font-medium text-foreground group-hover:text-primary">
                                {order.title}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${serviceOrderPriorityClasses[order.priority]}`}
                              >
                                {serviceOrderPriorityLabels[order.priority]}
                              </span>
                              {order.reworkOfServiceOrderId ? (
                                <span className="inline-flex items-center gap-0.5 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">
                                  <RefreshCcwIcon className="h-2.5 w-2.5" />
                                  Retrabalho 30d
                                </span>
                              ) : null}
                            </div>
                            {order.typeName ? (
                              <p className="text-xs text-muted-foreground">{order.typeName}</p>
                            ) : null}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium text-foreground">
                            {order.clientName}
                          </div>
                          {order.cityLabel ? (
                            <p className="text-xs text-muted-foreground">{order.cityLabel}</p>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium text-foreground">
                            {order.technicianName ?? "Não atribuído"}
                          </div>
                          {order.scheduledStartAt ? (
                            <p className="text-muted-foreground">
                              {new Intl.DateTimeFormat("pt-BR", {
                                dateStyle: "short",
                                timeStyle: "short",
                              }).format(new Date(order.scheduledStartAt))}
                            </p>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openScheduleDialog(order)}
                              className="text-primary hover:underline"
                            >
                              Agendar agora
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          {sla === "breached" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">
                              <AlertTriangleIcon className="h-3 w-3" />
                              Estourado
                            </span>
                          ) : sla === "warning" ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">
                              <ClockIcon className="h-3 w-3" />
                              &lt; 2h
                            </span>
                          ) : sla === "ok" ? (
                            <span className="text-xs text-muted-foreground">No prazo</span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${serviceOrderStatusBadgeClasses[order.status]}`}
                          >
                            {serviceOrderStatusLabels[order.status]}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-medium text-foreground">
                          {order.billableTotal > 0 ? formatCurrency(order.billableTotal) : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* VISÃO 2: KANBAN COM ESTÁGIO DE ORÇAMENTO E DRAG & DROP */}
      {view === "kanban" ? (
        <div className="grid gap-4 overflow-x-auto pb-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {KANBAN_COLUMNS.map((col) => {
            const colOrders = orders.filter((o) => col.statuses.includes(o.status));
            const colTotal = colOrders.reduce((acc, o) => acc + o.billableTotal, 0);

            return (
              <div
                key={col.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleKanbanDrop(col.targetStatus)}
                className="flex min-h-[460px] flex-col rounded-lg border bg-muted/25 p-2.5"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-navy">
                      {col.label}
                    </h3>
                    {col.showSum && colTotal > 0 ? (
                      <p className="text-[11px] font-semibold text-primary">
                        {formatCurrency(colTotal)}
                      </p>
                    ) : null}
                  </div>
                  <span className="rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-foreground ring-1 ring-border">
                    {colOrders.length}
                  </span>
                </div>

                <div className="flex-1 space-y-2">
                  {colOrders.map((order) => {
                    const sla = computeSlaState(order.slaResolutionDueAt, order.status);
                    return (
                      <div
                        key={order.id}
                        draggable
                        onDragStart={() => setDraggingOrderId(order.id)}
                        onDragEnd={() => setDraggingOrderId(null)}
                        className="cursor-grab rounded-lg border bg-card p-3 shadow-xs transition-shadow hover:shadow-md active:cursor-grabbing"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <Link
                            href={`/service-orders/${order.id}`}
                            className="font-mono text-xs font-bold text-navy hover:text-primary"
                          >
                            {order.code}
                          </Link>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${serviceOrderPriorityClasses[order.priority]}`}
                          >
                            {serviceOrderPriorityLabels[order.priority]}
                          </span>
                        </div>
                        <Link
                          href={`/service-orders/${order.id}`}
                          className="mt-1 block text-sm font-semibold text-foreground hover:text-primary line-clamp-2"
                        >
                          {order.title}
                        </Link>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {order.clientName}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t pt-2 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 truncate">
                            <UserIcon className="h-3 w-3" />
                            {order.technicianName ?? "Sem técnico"}
                          </span>
                          {sla === "breached" ? (
                            <span className="font-semibold text-destructive">SLA!</span>
                          ) : order.billableTotal > 0 ? (
                            <span className="font-semibold text-navy">
                              {formatCurrency(order.billableTotal)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* VISÃO 3: AGENDA / TIMELINE HORIZONTAL POR TÉCNICO */}
      {view === "timeline" ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div>
              <CardTitle className="text-base">Agenda de Despacho por Técnico</CardTitle>
              <CardDescription>
                Visualize a ocupação horária da equipe e clique em qualquer OS sem agenda para encaixar numa janela livre.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => shiftTimelineDay(-1)}>
                <ChevronLeftIcon className="h-4 w-4" />
              </Button>
              <Input
                type="date"
                value={timelineDate}
                onChange={(e) => setTimelineDate(e.target.value)}
                className="w-40"
              />
              <Button variant="outline" size="icon" onClick={() => shiftTimelineDay(1)}>
                <ChevronRightIcon className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full min-w-[820px] border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="w-44 border-r p-2.5 text-left font-semibold text-navy">
                      Técnico
                    </th>
                    {TIMELINE_HOURS.map((hour) => (
                      <th
                        key={hour}
                        className="border-r p-2 text-center font-medium text-muted-foreground"
                      >
                        {String(hour).padStart(2, "0")}h
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...technicians.map((t) => ({ id: t.userId, label: t.name })),
                    { id: "__unassigned__", label: "Sem técnico" },
                  ].map((lane) => {
                    const laneOrders = orders.filter((o) => {
                      const matchesLane =
                        lane.id === "__unassigned__"
                          ? !o.assignedTechnicianId
                          : o.assignedTechnicianId === lane.id;
                      if (!matchesLane || !o.scheduledStartAt) return false;
                      return o.scheduledStartAt.slice(0, 10) === timelineDate;
                    });

                    return (
                      <tr key={lane.id} className="border-b last:border-b-0">
                        <td className="border-r bg-card p-2.5 font-medium text-foreground">
                          {lane.label}
                        </td>
                        {TIMELINE_HOURS.map((hour) => {
                          const slotOrders = laneOrders.filter(
                            (o) => new Date(o.scheduledStartAt!).getHours() === hour,
                          );

                          return (
                            <td key={hour} className="h-16 border-r p-1 align-top">
                              <div className="space-y-1">
                                {slotOrders.map((order) => (
                                  <Link
                                    key={order.id}
                                    href={`/service-orders/${order.id}`}
                                    className="block rounded bg-primary px-1.5 py-1 text-[10px] font-medium text-primary-foreground shadow-xs hover:bg-navy"
                                  >
                                    <div className="font-mono font-bold">{order.code}</div>
                                    <div className="truncate">{order.clientName}</div>
                                  </Link>
                                ))}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Fila de OS sem agendamento */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Fila pendente de agendamento (
                {
                  orders.filter(
                    (o) =>
                      !o.scheduledStartAt &&
                      !["completed", "invoiced", "canceled"].includes(o.status),
                  ).length
                }
                )
              </p>
              <div className="flex flex-wrap gap-2">
                {orders
                  .filter(
                    (o) =>
                      !o.scheduledStartAt &&
                      !["completed", "invoiced", "canceled"].includes(o.status),
                  )
                  .slice(0, 12)
                  .map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => openScheduleDialog(order)}
                      className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-xs hover:border-primary hover:bg-sky/15"
                    >
                      <span className="font-mono font-bold text-navy">{order.code}</span>
                      <span className="max-w-[180px] truncate font-medium text-foreground">
                        {order.title}
                      </span>
                      <span className="text-primary">Agendar</span>
                    </button>
                  ))}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* VISÃO 4: MAPA OPERACIONAL MAPBOX */}
      {view === "map" ? <ServiceOrdersMap orders={orders} /> : null}

      {/* Modal Quick Create (<15s) */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Abrir Nova Ordem de Serviço</DialogTitle>
            <DialogDescription>
              Abertura rápida: o Tipo de OS já configura SLA, checklist condicional e regra de cobertura automaticamente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Cliente *</Label>
                <Select
                  value={clientId}
                  onValueChange={(v) => {
                    setClientId(v);
                    setContractId("");
                    setAssetId("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tipo de OS (Template)</Label>
                <Select
                  value={typeId || "none"}
                  onValueChange={(v) => setTypeId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Avulsa (sem template)</SelectItem>
                    {types.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {selectedType ? (
              <div className="flex flex-wrap items-center gap-3 rounded-md border bg-sky/20 px-3 py-2 text-xs text-navy">
                <span>
                  SLA: <strong>{selectedType.defaultSlaResponseHours}h</strong> resposta ·{" "}
                  <strong>{selectedType.defaultSlaResolutionHours}h</strong> solução
                </span>
                <span>Duração: {selectedType.defaultDurationMinutes} min</span>
                {selectedType.hasChecklist ? <span>Checklist automático incluso</span> : null}
                {selectedType.requiresQuoteApproval ? (
                  <span className="font-semibold">Inicia em Orçamento</span>
                ) : null}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="osTitle">Título / Resumo do Chamado *</Label>
              <Input
                id="osTitle"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Câmera do portão principal sem sinal / Troca de bateria central"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="osDesc">Descrição / Sintoma relatado</Label>
              <textarea
                id="osDesc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Detalhes repassados pelo cliente ou pela central..."
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Contrato vinculado (opcional)</Label>
                <Select
                  value={contractId || "none"}
                  onValueChange={(v) => setContractId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sem contrato" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Atendimento avulso (sem contrato)</SelectItem>
                    {clientContracts.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Equipamento / Ativo (opcional)</Label>
                <Select
                  value={assetId || "none"}
                  onValueChange={(v) => setAssetId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sem ativo específico" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum ativo específico</SelectItem>
                    {clientAssets.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                        {a.serialNumber ? ` (S/N: ${a.serialNumber})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Prioridade</Label>
                <Select
                  value={priority}
                  onValueChange={(v) => setPriority(v as ServiceOrderPriority)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(serviceOrderPriorityLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Técnico responsável</Label>
                <Select
                  value={assignedTechnicianId || "none"}
                  onValueChange={(v) => setAssignedTechnicianId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Definir depois" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Deixar na fila (triagem)</SelectItem>
                    {technicians.map((t) => (
                      <SelectItem key={t.userId} value={t.userId}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="osSched">Agendar para</Label>
                <Input
                  id="osSched"
                  type="datetime-local"
                  value={scheduledStartAt}
                  onChange={(e) => setScheduledStartAt(e.target.value)}
                />
              </div>
            </div>

            {createError ? (
              <p className="text-sm font-medium text-destructive">{createError}</p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Abrindo OS..." : "Criar Ordem de Serviço"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Rápido de Agendamento */}
      <Dialog
        open={Boolean(scheduleDialogOrder)}
        onOpenChange={(open) => {
          if (!open) setScheduleDialogOrder(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Agendar {scheduleDialogOrder?.code}</DialogTitle>
            <DialogDescription>{scheduleDialogOrder?.title}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSchedule} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Técnico</Label>
              <Select
                value={schedTechId || "none"}
                onValueChange={(v) => setSchedTechId(v === "none" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o técnico" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem técnico</SelectItem>
                  {technicians.map((t) => (
                    <SelectItem key={t.userId} value={t.userId}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="schedDt">Data e hora</Label>
              <Input
                id="schedDt"
                type="datetime-local"
                value={schedDateTime}
                onChange={(e) => setSchedDateTime(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setScheduleDialogOrder(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar agendamento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
