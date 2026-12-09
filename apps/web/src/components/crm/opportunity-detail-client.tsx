"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  Building2Icon,
  CheckCircle2Icon,
  CheckIcon,
  ClipboardListIcon,
  CopyIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileDownIcon,
  FileTextIcon,
  Loader2Icon,
  MessageCircleIcon,
  RotateCcwIcon,
  SearchIcon,
  ShoppingCartIcon,
  XCircleIcon,
} from "lucide-react";

import { lookupCnpjAction } from "@/actions/cnpj";
import { resolvePendingClientRegistrationAction } from "@/actions/crm-accounts";
import {
  moveOpportunityStageAction,
  reopenLostOpportunityAction,
} from "@/actions/crm-opportunities";
import {
  createDraftSalesOrderFromCrmAction,
  createServiceOrderFromCrmAction,
} from "@/actions/crm-opportunity-links";
import {
  ActivityQuickBar,
  CompleteAndFollowUpDialog,
} from "@/components/crm/activity-quick-bar";
import {
  ProposalBuilderDialog,
  type CatalogProductOption,
  type CatalogServiceOption,
} from "@/components/crm/proposal-builder-dialog";
import { LoseOpportunityDialog, WinOpportunityDialog } from "@/components/crm/win-lose-dialogs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildWhatsappUrl,
  CRM_ACTIVITY_OUTCOME_LABELS,
  CRM_ACTIVITY_TYPE_LABELS,
  CRM_PROPOSAL_STATUS_LABELS,
  CRM_SALE_TYPE_LABELS,
  interpolateWhatsappTemplate,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import type { OpportunityErpProgress } from "@/server/crm/erp-handoff-service";

type OpportunityDetailClientProps = {
  opportunity: {
    id: string;
    pipelineId: string;
    stageId: string;
    accountId: string;
    title: string;
    saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
    status: "open" | "won" | "lost";
    estimatedOneTimeAmount: number | null;
    estimatedMrrAmount: number | null;
    expectedCloseDate: string | null;
    origin: string;
    notes: string | null;
    conversionStatus: "none" | "pending_registration" | "linked";
    conversionPendingReason: string | null;
    lossReasonName: string | null;
    lossNotes: string | null;
    version: number;
    wonAt: string | null;
    lostAt: string | null;
    createdAt: string;
  };
  account: {
    id: string;
    name: string;
    tradeName: string | null;
    normalizedDocument: string | null;
    clientId: string | null;
    phone: string | null;
    email: string | null;
  };
  openStages: Array<{ id: string; name: string; probabilityPercent: number }>;
  lossReasons: Array<{ id: string; name: string }>;
  proposals: Array<{
    id: string;
    code: string;
    title: string;
    status: string;
    publicToken: string;
    validUntil: string | null;
    totalOneTimeAmount: number;
    totalMrrAmount: number;
    viewCount: number;
    lastViewedAt: string | null;
    acceptedAt: string | null;
    acceptedByName: string | null;
    rejectionReason: string | null;
    createdAt: string;
    hasProductItems: boolean;
  }>;
  activities: Array<{
    id: string;
    type: string;
    status: string;
    title: string;
    dueAt: string | null;
    completedAt: string | null;
    outcome: string | null;
    notes: string | null;
    aiVoiceTranscript: string | null;
    createdAt: string;
  }>;
  events: Array<{
    id: string;
    eventType: string;
    actorLabel: string | null;
    summary: string;
    createdAt: string;
  }>;
  erpProgress: OpportunityErpProgress;
  products: CatalogProductOption[];
  services: CatalogServiceOption[];
  companyName: string;
  sellerName: string;
  defaultValidDays: number;
  defaultProposalTerms: string | null;
  whatsappTemplate: string;
  canCreateContract: boolean;
  canCreateSalesOrder: boolean;
  canCreateServiceOrder: boolean;
};

export function OpportunityDetailClient({
  opportunity,
  account,
  openStages,
  lossReasons,
  proposals,
  activities,
  events,
  erpProgress,
  products,
  services,
  companyName,
  sellerName,
  defaultValidDays,
  defaultProposalTerms,
  whatsappTemplate,
  canCreateContract,
  canCreateSalesOrder,
  canCreateServiceOrder,
}: OpportunityDetailClientProps) {
  const [isPending, startTransition] = useTransition();
  const [winOpen, setWinOpen] = useState(false);
  const [loseOpen, setLoseOpen] = useState(false);
  const [completeTarget, setCompleteTarget] = useState<{
    id: string;
    title: string;
    type: string;
  } | null>(null);
  const [copiedProposalId, setCopiedProposalId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Resolver cadastro pendente inline
  const [pendingDoc, setPendingDoc] = useState(account.normalizedDocument ?? "");
  const [pendingLegalName, setPendingLegalName] = useState(account.name);
  const [cnpjLoading, setCnpjLoading] = useState(false);

  const pendingActivities = activities.filter((a) => a.status === "pending");
  const completedActivities = activities.filter((a) => a.status !== "pending");
  const activeProposal =
    proposals.find((p) => p.status === "accepted") ??
    proposals.find((p) => p.status !== "superseded") ??
    proposals[0] ??
    null;

  // Stepper Lead-to-Cash 360°
  const steps = [
    { label: "Lead", done: true },
    { label: "Proposta", done: proposals.length > 0 },
    { label: "Ganho", done: opportunity.status === "won" },
    {
      label: "Cliente ERP",
      done: Boolean(account.clientId) && opportunity.conversionStatus === "linked",
    },
    { label: "Pedido / Contrato / OS", done: erpProgress.hasOperationalDocument },
    { label: "Nota Fiscal", done: erpProgress.hasAuthorizedInvoice },
    { label: "Pago", done: erpProgress.hasPaidReceivable },
  ];

  function handleMoveStage(stageId: string) {
    if (stageId === opportunity.stageId || opportunity.status !== "open") return;
    setError(null);
    startTransition(async () => {
      const res = await moveOpportunityStageAction({
        opportunityId: opportunity.id,
        targetStageId: stageId,
        version: opportunity.version,
      });
      if (!res.success) setError(res.error);
    });
  }

  function handleReopen() {
    setError(null);
    startTransition(async () => {
      const res = await reopenLostOpportunityAction({
        opportunityId: opportunity.id,
        version: opportunity.version,
      });
      if (!res.success) setError(res.error);
    });
  }

  async function handleLookupPendingCnpj() {
    const digits = pendingDoc.replace(/\D/g, "");
    if (digits.length !== 14) {
      setError("Informe um CNPJ com 14 dígitos.");
      return;
    }
    setCnpjLoading(true);
    setError(null);
    try {
      const res = await lookupCnpjAction(digits);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setPendingLegalName(res.data.legalName);
    } finally {
      setCnpjLoading(false);
    }
  }

  function handleResolveRegistration(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await resolvePendingClientRegistrationAction({
        accountId: account.id,
        document: pendingDoc,
        legalName: pendingLegalName,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setFeedback(
        res.clientCreated
          ? "Cliente criado no ERP (faturamento em lote desabilitado) e venda vinculada!"
          : "Cliente existente no ERP vinculado com sucesso!",
      );
    });
  }

  function handleCreateInstallationOs() {
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await createServiceOrderFromCrmAction({
        opportunityId: opportunity.id,
        proposalId: activeProposal?.id ?? null,
        title: `Instalação / Execução — ${opportunity.title}`,
        priority: "normal",
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setFeedback(`Ordem de Serviço ${res.code} aberta na fila da equipe técnica!`);
    });
  }

  function handleCreateDraftSalesOrder(proposalId: string) {
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await createDraftSalesOrderFromCrmAction({
        opportunityId: opportunity.id,
        proposalId,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      setFeedback(
        `Pedido de Venda #${res.orderNumber} criado em rascunho em Pedidos de Venda (sem baixar estoque nem emitir NF-e).`,
      );
    });
  }

  async function copyProposalLink(proposalId: string, token: string) {
    const url = `${window.location.origin}/proposta/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedProposalId(proposalId);
      setTimeout(() => setCopiedProposalId(null), 2000);
    } catch {
      // ignore
    }
  }

  const defaultWaText = interpolateWhatsappTemplate(whatsappTemplate, {
    contato: account.tradeName || account.name,
    empresaCliente: account.name,
    vendedor: sellerName,
    empresa: companyName,
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title={opportunity.title}
        description={`${account.tradeName || account.name} · ${CRM_SALE_TYPE_LABELS[opportunity.saleType]}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm">
                <ArrowLeftIcon className="mr-1.5 size-4" />
                Voltar
              </Link>
            </Button>

            {opportunity.status === "open" ? (
              <>
                <ProposalBuilderDialog
                  opportunityId={opportunity.id}
                  defaultTitle={opportunity.title}
                  defaultValidDays={defaultValidDays}
                  defaultTerms={defaultProposalTerms}
                  products={products}
                  services={services}
                  onCreated={(url) => {
                    setFeedback(`Proposta gerada! Link Mágico pronto: ${url}`);
                  }}
                />
                <Button
                  size="sm"
                  onClick={() => setWinOpen(true)}
                  className="gap-1.5 bg-success text-primary-foreground hover:bg-success/90"
                >
                  <CheckCircle2Icon className="size-4" />
                  Ganhar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setLoseOpen(true)}
                  className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
                >
                  <XCircleIcon className="size-4" />
                  Perder
                </Button>
              </>
            ) : opportunity.status === "lost" ? (
              <Button size="sm" variant="outline" onClick={handleReopen} disabled={isPending}>
                <RotateCcwIcon className="mr-1.5 size-4" />
                Reabrir negociação
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Stepper Lead-to-Cash 360° */}
      <Card>
        <CardContent className="p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {steps.map((step, idx) => (
              <div key={step.label} className="flex items-center gap-2 text-xs">
                <span
                  className={`flex size-6 items-center justify-center rounded-full text-[11px] font-bold ${
                    step.done
                      ? "bg-success text-primary-foreground"
                      : "border bg-muted text-muted-foreground"
                  }`}
                >
                  {step.done ? <CheckIcon className="size-3.5" /> : idx + 1}
                </span>
                <span
                  className={
                    step.done ? "font-semibold text-foreground" : "text-muted-foreground"
                  }
                >
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Barra interativa de Etapas do Funil (quando em aberto) */}
      {opportunity.status === "open" ? (
        <div className="flex flex-wrap gap-1.5">
          {openStages.map((st) => {
            const active = st.id === opportunity.stageId;
            return (
              <button
                key={st.id}
                type="button"
                disabled={isPending}
                onClick={() => handleMoveStage(st.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {st.name} <span className="opacity-70">({st.probabilityPercent}%)</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-medium text-destructive">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div className="rounded-lg border border-success/30 bg-success-soft px-4 py-2.5 text-xs font-medium text-success">
          {feedback}
        </div>
      ) : null}

      {/* Card de Perda */}
      {opportunity.status === "lost" ? (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="p-4 text-xs">
            <p className="font-semibold text-destructive">
              Negociação perdida — Motivo: {opportunity.lossReasonName ?? "Não especificado"}
            </p>
            {opportunity.lossNotes ? (
              <p className="mt-1 text-muted-foreground">{opportunity.lossNotes}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* PAINEL DE PÓS-VENDA & PASSAGEM AO ERP (quando Ganho) */}
      {opportunity.status === "won" ? (
        <Card className="border-success/40 bg-success-soft/20">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-navy">
              <CheckCircle2Icon className="size-5 text-success" />
              Venda Ganha — Passagem para a Esteira do ERP
            </CardTitle>
            <CardDescription>
              Sem redigitação: crie ou abra o fluxo operacional/financeiro correto a partir desta
              venda.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {opportunity.conversionStatus === "pending_registration" || !account.clientId ? (
              <form
                onSubmit={handleResolveRegistration}
                className="space-y-3 rounded-lg border border-warning/40 bg-card p-3.5"
              >
                <div className="flex items-start gap-2 text-xs text-warning">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Cadastro pendente no ERP</p>
                    <p className="text-muted-foreground">
                      {opportunity.conversionPendingReason ||
                        "Informe o CPF ou CNPJ para criar ou vincular o cliente no ERP."}
                    </p>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">CPF ou CNPJ *</Label>
                    <div className="flex gap-1.5">
                      <Input
                        value={pendingDoc}
                        onChange={(e) => setPendingDoc(e.target.value)}
                        placeholder="00.000.000/0001-00"
                        className="h-8 text-xs"
                        required
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-2"
                        onClick={handleLookupPendingCnpj}
                        disabled={cnpjLoading}
                      >
                        {cnpjLoading ? (
                          <Loader2Icon className="size-3.5 animate-spin" />
                        ) : (
                          <SearchIcon className="size-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Razão social / Nome</Label>
                    <Input
                      value={pendingLegalName}
                      onChange={(e) => setPendingLegalName(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button type="submit" size="sm" className="h-8 w-full text-xs" disabled={isPending}>
                      Vincular / Criar Cliente ERP
                    </Button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Building2Icon className="size-4 text-primary" />
                    <span>
                      Cliente ERP vinculado: <strong>{account.name}</strong>
                    </span>
                  </div>
                  <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                    <Link href={`/clients/${account.clientId}`}>
                      Ver cadastro fiscal
                      <ExternalLinkIcon className="ml-1 size-3" />
                    </Link>
                  </Button>
                </div>

                {/* Atalhos diretos para os 3 fluxos do ERP */}
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {canCreateServiceOrder ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      onClick={handleCreateInstallationOs}
                      className="h-auto flex-col items-start gap-1 bg-card p-3 text-left"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                        <ClipboardListIcon className="size-4 text-primary" />
                        Abrir OS de Instalação
                      </span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        Já envia para a fila técnica com cliente e itens da proposta.
                      </span>
                    </Button>
                  ) : null}

                  {canCreateSalesOrder && activeProposal?.hasProductItems ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      onClick={() => handleCreateDraftSalesOrder(activeProposal.id)}
                      className="h-auto flex-col items-start gap-1 bg-card p-3 text-left"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                        <ShoppingCartIcon className="size-4 text-primary" />
                        Gerar Pedido (Rascunho)
                      </span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        Puxa os produtos da {activeProposal.code} sem baixar estoque/NF-e.
                      </span>
                    </Button>
                  ) : canCreateSalesOrder ? (
                    <Button
                      variant="outline"
                      className="h-auto flex-col items-start gap-1 bg-card p-3 text-left"
                      asChild
                    >
                      <Link href={`/sales?clientId=${account.clientId}`}>
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                          <ShoppingCartIcon className="size-4 text-primary" />
                          Abrir Pedidos de Venda
                        </span>
                        <span className="text-[11px] font-normal text-muted-foreground">
                          Criar pedido de equipamentos no módulo de vendas.
                        </span>
                      </Link>
                    </Button>
                  ) : null}

                  {canCreateContract ? (
                    <Button
                      variant="outline"
                      className="h-auto flex-col items-start gap-1 bg-card p-3 text-left"
                      asChild
                    >
                      <Link
                        href={`/contracts/new?clientId=${account.clientId}&crmOpportunityId=${opportunity.id}&name=${encodeURIComponent(
                          opportunity.title,
                        )}${
                          (activeProposal?.totalMrrAmount || opportunity.estimatedMrrAmount)
                            ? `&amount=${
                                activeProposal?.totalMrrAmount || opportunity.estimatedMrrAmount
                              }`
                            : ""
                        }&returnTo=${encodeURIComponent(
                          `/crm/opportunities/${opportunity.id}`,
                        )}`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                          <FileTextIcon className="size-4 text-primary" />
                          Criar Contrato Recorrente
                        </span>
                        <span className="text-[11px] font-normal text-muted-foreground">
                          Abre contrato com cliente pré-selecionado para revisão.
                        </span>
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            )}

            {/* Documentos já gerados no ERP (Via de mão dupla!) */}
            {erpProgress.links.length > 0 ? (
              <div className="space-y-2 border-t pt-3">
                <p className="text-xs font-semibold text-foreground">
                  Documentos já vinculados no ERP ({erpProgress.links.length})
                </p>
                <div className="space-y-1.5">
                  {erpProgress.links.map((doc) => (
                    <div
                      key={doc.linkId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-foreground">{doc.codeOrName}</p>
                        <p className="text-[11px] text-muted-foreground">
                          Status: {doc.status}
                          {doc.invoiceStatus ? ` · Fiscal: ${doc.invoiceStatus}` : ""}
                          {doc.paymentStatus ? ` · Pagamento: ${doc.paymentStatus}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {doc.amount !== null ? (
                          <span className="font-mono font-semibold">
                            {formatCurrency(doc.amount)}
                          </span>
                        ) : null}
                        <Button size="sm" variant="ghost" className="h-7 text-xs" asChild>
                          <Link href={doc.href}>Abrir →</Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Grid Principal: Esquerda (Atividades + Timeline) | Direita (Resumo + Propostas) */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {/* Atividades pendentes */}
          {pendingActivities.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  Próximas ações agendadas ({pendingActivities.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {pendingActivities.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-primary/20 bg-accent/25 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{act.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {CRM_ACTIVITY_TYPE_LABELS[
                          act.type as keyof typeof CRM_ACTIVITY_TYPE_LABELS
                        ] ?? act.type}
                        {act.dueAt
                          ? ` · ${new Intl.DateTimeFormat("pt-BR", {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(act.dueAt))}`
                          : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="h-7 gap-1 text-xs"
                      onClick={() =>
                        setCompleteTarget({ id: act.id, title: act.title, type: act.type })
                      }
                    >
                      <CheckIcon className="size-3" />
                      Concluir
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Barra rápida de nova atividade / WhatsApp / Voz IA */}
          <ActivityQuickBar
            accountId={account.id}
            opportunityId={opportunity.id}
            phone={account.phone}
            whatsappMessage={defaultWaText}
          />

          {/* Linha do Tempo Unificada */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Linha do Tempo Comercial</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {completedActivities.length === 0 && events.length === 0 ? (
                <p className="text-xs text-muted-foreground">Nenhuma interação registrada ainda.</p>
              ) : (
                <div className="space-y-2.5">
                  {completedActivities.map((act) => (
                    <div key={act.id} className="rounded-md border bg-muted/20 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          [
                          {CRM_ACTIVITY_TYPE_LABELS[
                            act.type as keyof typeof CRM_ACTIVITY_TYPE_LABELS
                          ] ?? act.type}
                          ] {act.title}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {new Intl.DateTimeFormat("pt-BR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(act.completedAt ?? act.createdAt))}
                        </span>
                      </div>
                      {act.outcome ? (
                        <p className="mt-0.5 text-[11px] font-medium text-primary">
                          Resultado: {CRM_ACTIVITY_OUTCOME_LABELS[act.outcome] ?? act.outcome}
                        </p>
                      ) : null}
                      {act.notes ? (
                        <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{act.notes}</p>
                      ) : null}
                      {act.aiVoiceTranscript ? (
                        <p className="mt-1.5 rounded bg-accent/40 p-2 text-[11px] italic text-muted-foreground">
                          Transcrição IA: &ldquo;{act.aiVoiceTranscript}&rdquo;
                        </p>
                      ) : null}
                    </div>
                  ))}

                  {events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-2 border-l-2 border-primary/40 pl-3 text-xs"
                    >
                      <div>
                        <p className="text-foreground">{ev.summary}</p>
                        {ev.actorLabel ? (
                          <p className="text-[11px] text-muted-foreground">Por {ev.actorLabel}</p>
                        ) : null}
                      </div>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(ev.createdAt))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Coluna Direita: Resumo + Propostas */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Resumo da Negociação</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Conta / Prospect</span>
                <Link
                  href={`/crm/accounts/${account.id}`}
                  className="font-semibold text-primary hover:underline"
                >
                  {account.tradeName || account.name}
                </Link>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Valor Avulso</span>
                <span className="font-mono font-semibold">
                  {opportunity.estimatedOneTimeAmount !== null
                    ? formatCurrency(opportunity.estimatedOneTimeAmount)
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Recorrente (MRR)</span>
                <span className="font-mono font-semibold text-primary">
                  {opportunity.estimatedMrrAmount !== null
                    ? `${formatCurrency(opportunity.estimatedMrrAmount)}/mês`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Origem</span>
                <span>{opportunity.origin}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Previsão</span>
                <span>{opportunity.expectedCloseDate ?? "Não definida"}</span>
              </div>
              {opportunity.notes ? (
                <div className="border-t pt-2">
                  <p className="text-[11px] font-medium text-muted-foreground">Notas comerciais</p>
                  <p className="mt-1 whitespace-pre-wrap text-foreground">{opportunity.notes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Propostas Comerciais */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm">Propostas ({proposals.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {proposals.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhuma proposta gerada ainda. Clique em <strong>Nova proposta</strong> no topo
                  para criar com itens do catálogo e Link Mágico.
                </p>
              ) : (
                proposals.map((prop) => {
                  const linkPath = `/proposta/${prop.publicToken}`;
                  const waProposalUrl = buildWhatsappUrl(
                    account.phone,
                    `Olá ${account.tradeName || account.name}! Segue a proposta ${prop.code} da ${companyName}: ${
                      typeof window !== "undefined" ? `${window.location.origin}${linkPath}` : linkPath
                    }`,
                  );
                  return (
                    <div
                      key={prop.id}
                      className={`space-y-2 rounded-lg border p-3 text-xs ${
                        prop.status === "accepted"
                          ? "border-success/40 bg-success-soft/30"
                          : prop.status === "superseded"
                            ? "opacity-60"
                            : "bg-card"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-navy">{prop.code}</span>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">
                          {CRM_PROPOSAL_STATUS_LABELS[
                            prop.status as keyof typeof CRM_PROPOSAL_STATUS_LABELS
                          ] ?? prop.status}
                        </span>
                      </div>
                      <p className="font-medium text-foreground">{prop.title}</p>
                      <div className="font-mono text-xs tabular-nums">
                        {prop.totalOneTimeAmount > 0 ? (
                          <p>Avulso: {formatCurrency(prop.totalOneTimeAmount)}</p>
                        ) : null}
                        {prop.totalMrrAmount > 0 ? (
                          <p className="text-primary">
                            MRR: {formatCurrency(prop.totalMrrAmount)}/mês
                          </p>
                        ) : null}
                      </div>

                      {prop.viewCount > 0 ? (
                        <p className="flex items-center gap-1 text-[11px] text-primary">
                          <EyeIcon className="size-3" />
                          Visualizada {prop.viewCount}x pelo cliente
                        </p>
                      ) : null}

                      {prop.acceptedAt ? (
                        <p className="text-[11px] font-semibold text-success">
                          Aprovada por {prop.acceptedByName} em{" "}
                          {new Intl.DateTimeFormat("pt-BR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(prop.acceptedAt))}
                        </p>
                      ) : null}

                      {prop.rejectionReason ? (
                        <p className="text-[11px] text-destructive">
                          Ajuste pedido: {prop.rejectionReason}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                          onClick={() => copyProposalLink(prop.id, prop.publicToken)}
                        >
                          {copiedProposalId === prop.id ? (
                            <>
                              <CheckIcon className="size-3 text-success" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <CopyIcon className="size-3" />
                              Link
                            </>
                          )}
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" asChild>
                          <a href={linkPath} target="_blank" rel="noopener noreferrer">
                            <ExternalLinkIcon className="size-3" />
                            Abrir
                          </a>
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" asChild>
                          <a
                            href={`/api/public/proposals/${prop.publicToken}/pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileDownIcon className="size-3" />
                            PDF
                          </a>
                        </Button>
                        {waProposalUrl ? (
                          <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]" asChild>
                            <a href={waProposalUrl} target="_blank" rel="noopener noreferrer">
                              <MessageCircleIcon className="size-3 text-success" />
                              WhatsApp
                            </a>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <WinOpportunityDialog
        open={winOpen}
        onOpenChange={setWinOpen}
        opportunity={{
          id: opportunity.id,
          title: opportunity.title,
          version: opportunity.version,
          saleType: opportunity.saleType,
        }}
        account={account}
      />

      <LoseOpportunityDialog
        open={loseOpen}
        onOpenChange={setLoseOpen}
        opportunity={{
          id: opportunity.id,
          title: opportunity.title,
          version: opportunity.version,
        }}
        lossReasons={lossReasons}
      />

      <CompleteAndFollowUpDialog
        activity={completeTarget}
        onClose={() => setCompleteTarget(null)}
      />
    </div>
  );
}
