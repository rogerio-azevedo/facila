"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  Building2Icon,
  CheckCircle2Icon,
  CheckIcon,
  ClipboardListIcon,
  CopyIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileDownIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  Loader2Icon,
  PencilIcon,
  RocketIcon,
  RotateCcwIcon,
  SearchIcon,
  SendIcon,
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
import { duplicateCrmProposalRevisionAction } from "@/actions/crm-proposals";
import {
  ActivityQuickBar,
  CompleteAndFollowUpDialog,
} from "@/components/crm/activity-quick-bar";
import {
  ConvertProposalErpDialog,
  type ConvertProposalItemDto,
} from "@/components/crm/convert-proposal-erp-dialog";
import {
  ProposalSendDialog,
  type ProposalSendContactOption,
} from "@/components/crm/proposal-send-dialog";
import { LoseOpportunityDialog, WinOpportunityDialog } from "@/components/crm/win-lose-dialogs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CRM_ACTIVITY_OUTCOME_LABELS,
  CRM_ACTIVITY_TYPE_LABELS,
  CRM_PROPOSAL_STATUS_LABELS,
  CRM_SALE_TYPE_LABELS,
  interpolateWhatsappTemplate,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import type { OpportunityErpProgress } from "@/server/crm/erp-handoff-service";

type OpportunityProposalDto = {
  id: string;
  code: string;
  title: string;
  status: string;
  publicToken: string;
  validUntil: string | null;
  oneTimeSubtotal: number;
  freightAmount: number;
  discountAmount: number;
  mrrDiscountAmount: number;
  totalOneTimeAmount: number;
  totalMrrAmount: number;
  paymentMethod: string;
  installmentsCount: number;
  scopeSummary: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  acceptedAt: string | null;
  acceptedByName: string | null;
  acceptedByDocument: string | null;
  rejectionReason: string | null;
  createdAt: string;
  hasProductItems: boolean;
  items: ConvertProposalItemDto[];
};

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
  contacts: ProposalSendContactOption[];
  openStages: Array<{ id: string; name: string; probabilityPercent: number }>;
  lossReasons: Array<{ id: string; name: string }>;
  proposals: OpportunityProposalDto[];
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
  companyName: string;
  sellerName: string;
  whatsappTemplate: string;
  emailConfigured: boolean;
  defaultEmailSubject: string;
  defaultEmailBody: string;
  canCreateContract: boolean;
  canCreateSalesOrder: boolean;
  canCreateServiceOrder: boolean;
  canCreateDirectReceivables: boolean;
};

export function OpportunityDetailClient({
  opportunity,
  account,
  contacts,
  openStages,
  lossReasons,
  proposals,
  activities,
  events,
  erpProgress,
  companyName,
  sellerName,
  whatsappTemplate,
  emailConfigured,
  defaultEmailSubject,
  defaultEmailBody,
  canCreateContract,
  canCreateSalesOrder,
  canCreateServiceOrder,
  canCreateDirectReceivables,
}: OpportunityDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [winOpen, setWinOpen] = useState(false);
  const [loseOpen, setLoseOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [sendTarget, setSendTarget] = useState<OpportunityProposalDto | null>(null);
  const [completeTarget, setCompleteTarget] = useState<{
    id: string;
    title: string;
    type: string;
    opportunityId?: string | null;
  } | null>(null);
  const [copiedProposalId, setCopiedProposalId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const acceptedProposal = proposals.find((p) => p.status === "accepted") ?? null;
  const activeProposal =
    acceptedProposal ??
    proposals.find((p) => p.status !== "superseded") ??
    proposals[0] ??
    null;

  // Resolver cadastro pendente inline (já pré-preenche documento vindo do aceite digital!)
  const [pendingDoc, setPendingDoc] = useState(
    account.normalizedDocument ?? acceptedProposal?.acceptedByDocument ?? "",
  );
  const [pendingLegalName, setPendingLegalName] = useState(account.name);
  const [cnpjLoading, setCnpjLoading] = useState(false);

  const pendingActivities = activities.filter((a) => a.status === "pending");
  const completedActivities = activities.filter((a) => a.status !== "pending");

  // Stepper Lead-to-Cash 360°
  const steps = [
    { label: "Lead", done: true },
    { label: "Proposta / Orçamento", done: proposals.length > 0 },
    { label: "Ganho", done: opportunity.status === "won" },
    {
      label: "Cliente ERP",
      done: Boolean(account.clientId) && opportunity.conversionStatus === "linked",
    },
    { label: "Pedido / OS / Faturamento", done: erpProgress.hasOperationalDocument },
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

  function handleReviseProposal(proposalId: string) {
    setError(null);
    startTransition(async () => {
      const res = await duplicateCrmProposalRevisionAction(proposalId);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(`/crm/proposals/${res.proposalId}/edit`);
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
                <Button size="sm" className="gap-1.5" asChild>
                  <Link href={`/crm/proposals/new?opportunityId=${opportunity.id}`}>
                    <FileSpreadsheetIcon className="size-4" aria-hidden="true" />
                    Novo Orçamento
                  </Link>
                </Button>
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

      {/* Banner de Proposta Aprovada aguardando fechamento */}
      {opportunity.status === "open" && acceptedProposal ? (
        <Card className="border-success/50 bg-success-soft/35">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-start gap-2.5 text-xs">
              <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" />
              <div>
                <p className="text-sm font-bold text-navy">
                  Proposta {acceptedProposal.code} aprovada digitalmente por{" "}
                  {acceptedProposal.acceptedByName || "Cliente"}!
                </p>
                <p className="text-muted-foreground">
                  Clique em concluir venda para converter o lead em Cliente ERP
                  {acceptedProposal.acceptedByDocument
                    ? ` (doc. ${acceptedProposal.acceptedByDocument} já preenchido)`
                    : ""}{" "}
                  e liberar a geração de Pedido, OS ou Faturamento.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              className="gap-1.5 bg-success text-primary-foreground hover:bg-success/90"
              onClick={() => setWinOpen(true)}
            >
              <CheckCircle2Icon className="size-4" />
              Concluir Venda Agora
            </Button>
          </CardContent>
        </Card>
      ) : null}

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
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base text-navy">
              <span className="flex items-center gap-2">
                <CheckCircle2Icon className="size-5 text-success" />
                Venda Ganha — Passagem para a Esteira do ERP
              </span>
              {account.clientId && activeProposal ? (
                <Button size="sm" className="gap-1.5" onClick={() => setConvertOpen(true)}>
                  <RocketIcon className="size-4" />
                  Assistente: Converter {activeProposal.code} no ERP
                </Button>
              ) : null}
            </CardTitle>
            <CardDescription>
              Sem redigitação: transforme o orçamento em Pedido de Venda, Ordem de Serviço,
              Faturamento Direto de Serviços ou Contrato Recorrente.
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
                    <Button
                      type="submit"
                      size="sm"
                      className="h-8 w-full text-xs"
                      disabled={isPending}
                    >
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

                {/* Atalhos diretos para os fluxos do ERP */}
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {canCreateServiceOrder ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isPending}
                      onClick={() =>
                        activeProposal ? setConvertOpen(true) : handleCreateInstallationOs()
                      }
                      className="h-auto flex-col items-start gap-1 bg-card p-3 text-left"
                    >
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                        <ClipboardListIcon className="size-4 text-primary" />
                        Abrir OS / Faturar Serviço
                      </span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        Escolha entre OS na fila técnica ou faturamento direto em Contas a Receber.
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
                        Puxa produtos da {activeProposal.code} com desconto rateado e frete.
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
                          activeProposal?.totalMrrAmount || opportunity.estimatedMrrAmount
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
                          Abre contrato com cliente e MRR pré-preenchidos para revisão.
                        </span>
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            )}

            {/* Documentos já gerados no ERP */}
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
                          {doc.signatureProgressLabel
                            ? ` · Assinatura: ${doc.signatureProgressLabel}`
                            : ""}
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
                        {doc.signatureHref ? (
                          <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                            <Link href={doc.signatureHref}>Acompanhar Assinatura</Link>
                          </Button>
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

      {/* Grid Principal */}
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
                        setCompleteTarget({
                          id: act.id,
                          title: act.title,
                          type: act.type,
                          opportunityId: opportunity.id,
                        })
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

          {/* Propostas / Orçamentos */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm">Propostas / Orçamentos ({proposals.length})</CardTitle>
              {opportunity.status === "open" ? (
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-primary" asChild>
                  <Link href={`/crm/proposals/new?opportunityId=${opportunity.id}`}>+ Novo</Link>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2.5">
              {proposals.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhum orçamento gerado ainda. Clique em <strong>Novo Orçamento</strong> no topo
                  para montar itens do catálogo e enviar diretamente pelo sistema.
                </p>
              ) : (
                proposals.map((prop) => {
                  const linkPath = `/proposta/${prop.publicToken}`;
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
                        <Link
                          href={`/crm/proposals/${prop.id}`}
                          className="font-mono font-bold text-navy hover:text-primary hover:underline"
                        >
                          {prop.code}
                        </Link>
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">
                          {CRM_PROPOSAL_STATUS_LABELS[
                            prop.status as keyof typeof CRM_PROPOSAL_STATUS_LABELS
                          ] ?? prop.status}
                        </span>
                      </div>
                      <Link
                        href={`/crm/proposals/${prop.id}`}
                        className="block font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {prop.title}
                      </Link>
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
                        {prop.status !== "superseded" ? (
                          <Button
                            size="sm"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => setSendTarget(prop)}
                          >
                            <SendIcon className="size-3" />
                            Enviar
                          </Button>
                        ) : null}
                        {prop.status === "draft" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            asChild
                          >
                            <Link href={`/crm/proposals/${prop.id}/edit`}>
                              <PencilIcon className="size-3" />
                              Editar
                            </Link>
                          </Button>
                        ) : prop.status !== "superseded" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            disabled={isPending}
                            onClick={() => handleReviseProposal(prop.id)}
                          >
                            <CopyPlusIcon className="size-3" />
                            Revisar
                          </Button>
                        ) : null}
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
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                          asChild
                        >
                          <a href={linkPath} target="_blank" rel="noopener noreferrer">
                            <ExternalLinkIcon className="size-3" />
                            Portal
                          </a>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 gap-1 px-2 text-[11px]"
                          asChild
                        >
                          <a
                            href={`/api/public/proposals/${prop.publicToken}/pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <FileDownIcon className="size-3" />
                            PDF
                          </a>
                        </Button>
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
        account={{
          ...account,
          normalizedDocument:
            account.normalizedDocument ?? acceptedProposal?.acceptedByDocument ?? null,
        }}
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

      {sendTarget ? (
        <ProposalSendDialog
          key={sendTarget.id}
          open={Boolean(sendTarget)}
          onOpenChange={(open) => {
            if (!open) setSendTarget(null);
          }}
          proposal={{
            id: sendTarget.id,
            code: sendTarget.code,
            title: sendTarget.title,
            publicToken: sendTarget.publicToken,
            totalOneTimeAmount: sendTarget.totalOneTimeAmount,
            totalMrrAmount: sendTarget.totalMrrAmount,
            validUntil: sendTarget.validUntil,
          }}
          customer={{
            name: account.tradeName || account.name,
            email: account.email,
            phone: account.phone,
          }}
          contacts={contacts}
          companyName={companyName}
          sellerName={sellerName}
          emailConfigured={emailConfigured}
          defaultEmailSubject={defaultEmailSubject}
          defaultEmailBody={defaultEmailBody}
          onSent={(msg) => setFeedback(msg)}
        />
      ) : null}

      {account.clientId && activeProposal ? (
        <ConvertProposalErpDialog
          open={convertOpen}
          onOpenChange={setConvertOpen}
          opportunity={{ id: opportunity.id, title: opportunity.title }}
          clientId={account.clientId}
          proposal={{
            id: activeProposal.id,
            code: activeProposal.code,
            title: activeProposal.title,
            oneTimeSubtotal: activeProposal.oneTimeSubtotal,
            freightAmount: activeProposal.freightAmount,
            discountAmount: activeProposal.discountAmount,
            mrrDiscountAmount: activeProposal.mrrDiscountAmount,
            totalOneTimeAmount: activeProposal.totalOneTimeAmount,
            totalMrrAmount: activeProposal.totalMrrAmount,
            paymentMethod: activeProposal.paymentMethod,
            installmentsCount: activeProposal.installmentsCount,
            scopeSummary: activeProposal.scopeSummary,
          }}
          items={activeProposal.items}
          existingLinks={erpProgress.links}
          canCreateSalesOrder={canCreateSalesOrder}
          canCreateServiceOrder={canCreateServiceOrder}
          canCreateDirectReceivables={canCreateDirectReceivables}
          canCreateContract={canCreateContract}
          onCompleted={(msg) => setFeedback(msg)}
        />
      ) : null}
    </div>
  );
}
