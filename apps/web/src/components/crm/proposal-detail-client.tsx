"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileDownIcon,
  LockIcon,
  MailIcon,
  MessageCircleIcon,
  PencilIcon,
  RocketIcon,
  SendIcon,
} from "lucide-react";

import { duplicateCrmProposalRevisionAction } from "@/actions/crm-proposals";
import {
  ConvertProposalErpDialog,
  type ConvertProposalItemDto,
} from "@/components/crm/convert-proposal-erp-dialog";
import {
  ProposalSendDialog,
  type ProposalSendContactOption,
} from "@/components/crm/proposal-send-dialog";
import { WinOpportunityDialog } from "@/components/crm/win-lose-dialogs";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CRM_PROPOSAL_CYCLE_LABELS,
  CRM_PROPOSAL_PAYMENT_LABELS,
  CRM_PROPOSAL_STATUS_LABELS,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import type { OpportunityErpProgress } from "@/server/crm/erp-handoff-service";

export type ProposalDetailItemDto = ConvertProposalItemDto & {
  sectionName: string | null;
  skuOrCode: string | null;
  detailedDescription: string | null;
  unitPrice: number;
  discount: number;
  unitCostSnapshot: number | null;
  billingCycle: string | null;
};

export type ProposalCommunicationDto = {
  id: string;
  channel: string;
  recipient: string;
  subject: string | null;
  includePdfAttachment: boolean;
  status: string;
  errorMessage: string | null;
  sentAt: string;
};

type ProposalDetailClientProps = {
  proposal: {
    id: string;
    code: string;
    title: string;
    status: string;
    rawStatus: string;
    versionNumber: number;
    publicToken: string;
    validUntil: string | null;
    oneTimeSubtotal: number;
    mrrSubtotal: number;
    freightAmount: number;
    discountAmount: number;
    mrrDiscountAmount: number;
    totalOneTimeAmount: number;
    totalMrrAmount: number;
    paymentMethod: string;
    installmentsCount: number;
    paymentTerms: string | null;
    scopeSummary: string | null;
    deliveryTerms: string | null;
    warrantyTerms: string | null;
    notes: string | null;
    internalNotes: string | null;
    sentAt: string | null;
    firstViewedAt: string | null;
    lastViewedAt: string | null;
    viewCount: number;
    acceptedAt: string | null;
    acceptedByName: string | null;
    acceptedByDocument: string | null;
    acceptedByIp: string | null;
    rejectedAt: string | null;
    rejectionReason: string | null;
    createdAt: string;
  };
  items: ProposalDetailItemDto[];
  opportunity: {
    id: string;
    title: string;
    status: "open" | "won" | "lost";
    saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
    version: number;
  };
  account: {
    id: string;
    name: string;
    tradeName: string | null;
    normalizedDocument: string | null;
    clientId: string | null;
    email: string | null;
    phone: string | null;
  };
  contacts: ProposalSendContactOption[];
  communications: ProposalCommunicationDto[];
  siblingVersions: Array<{
    id: string;
    code: string;
    status: string;
    createdAt: string;
  }>;
  erpProgress: OpportunityErpProgress;
  companyName: string;
  sellerName: string;
  emailConfigured: boolean;
  defaultEmailSubject: string;
  defaultEmailBody: string;
  canViewMargin: boolean;
  canCreateSalesOrder: boolean;
  canCreateServiceOrder: boolean;
  canCreateDirectReceivables: boolean;
  canCreateContract: boolean;
  initialOpenSend?: boolean;
};

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

function fmtYmd(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

export function ProposalDetailClient({
  proposal,
  items,
  opportunity,
  account,
  contacts,
  communications,
  siblingVersions,
  erpProgress,
  companyName,
  sellerName,
  emailConfigured,
  defaultEmailSubject,
  defaultEmailBody,
  canViewMargin,
  canCreateSalesOrder,
  canCreateServiceOrder,
  canCreateDirectReceivables,
  canCreateContract,
  initialOpenSend = false,
}: ProposalDetailClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [sendOpen, setSendOpen] = useState(initialOpenSend && proposal.rawStatus !== "superseded");
  const [convertOpen, setConvertOpen] = useState(false);
  const [winOpen, setWinOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const oneTimeItems = items.filter((i) => i.billingKind === "one_time");
  const recurringItems = items.filter((i) => i.billingKind === "recurring");

  const statusLabel =
    CRM_PROPOSAL_STATUS_LABELS[proposal.status as keyof typeof CRM_PROPOSAL_STATUS_LABELS] ??
    proposal.status;

  const canConvertToErp =
    opportunity.status === "won" &&
    Boolean(account.clientId) &&
    proposal.rawStatus !== "superseded";

  // Margem estimada
  const marginSummary = (() => {
    if (!canViewMargin) return null;
    let revenue = 0;
    let cost = 0;
    let count = 0;
    for (const item of items) {
      if (item.itemKind === "product" && item.unitCostSnapshot !== null) {
        revenue += item.totalPrice;
        cost += item.quantity * item.unitCostSnapshot;
        count += 1;
      }
    }
    if (count === 0 || revenue <= 0) return null;
    const profit = revenue - cost;
    const pct = Math.round((profit / revenue) * 100);
    return { revenue, cost, profit, pct, count };
  })();

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/proposta/${proposal.publicToken}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  function handleCreateRevision() {
    setError(null);
    startTransition(async () => {
      const res = await duplicateCrmProposalRevisionAction(proposal.id);
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.push(`/crm/proposals/${res.proposalId}/edit`);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${proposal.code} · ${proposal.title}`}
        description={`${account.tradeName || account.name} · Negociação: ${opportunity.title}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm/proposals">
                <ArrowLeftIcon className="mr-1.5 size-4" />
                Propostas
              </Link>
            </Button>

            {proposal.rawStatus === "draft" ? (
              <Button size="sm" variant="outline" className="gap-1.5" asChild>
                <Link href={`/crm/proposals/${proposal.id}/edit`}>
                  <PencilIcon className="size-3.5" />
                  Editar Rascunho
                </Link>
              </Button>
            ) : proposal.rawStatus !== "superseded" ? (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={isPending}
                onClick={handleCreateRevision}
              >
                <CopyPlusIcon className="size-3.5" />
                {isPending ? "Clonando..." : "Nova Revisão (v+1)"}
              </Button>
            ) : null}

            {proposal.rawStatus !== "superseded" ? (
              <Button size="sm" className="gap-1.5" onClick={() => setSendOpen(true)}>
                <SendIcon className="size-3.5" />
                Enviar ao Cliente
              </Button>
            ) : null}
          </div>
        }
      />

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

      {/* Banners contextuais de ação imediata */}
      {proposal.status === "accepted" && opportunity.status === "open" ? (
        <Card className="border-success/50 bg-success-soft/35">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="flex items-start gap-2.5 text-xs">
              <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" />
              <div>
                <p className="text-sm font-bold text-navy">
                  Orçamento aprovado digitalmente por {proposal.acceptedByName || "Cliente"}!
                </p>
                <p className="text-muted-foreground">
                  Conclua a venda para converter o lead em Cliente no ERP (
                  {proposal.acceptedByDocument
                    ? `CPF/CNPJ informado no aceite: ${proposal.acceptedByDocument}`
                    : "com consulta automática de CNPJ"}
                  ) e gerar Pedido, OS ou Faturamento.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              className="gap-1.5 bg-success text-primary-foreground hover:bg-success/90"
              onClick={() => setWinOpen(true)}
            >
              <CheckCircle2Icon className="size-4" />
              Concluir Venda &amp; Converter Cliente
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {canConvertToErp ? (
        <Card className="border-primary/35 bg-accent/25">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="text-xs">
              <p className="text-sm font-bold text-navy">
                Venda ganha &amp; Cliente ERP vinculado — pronto para faturar / executar
              </p>
              <p className="text-muted-foreground">
                Gere o Pedido de Venda de produtos, abra a OS técnica ou lance faturamento direto
                de serviços em Contas a Receber.
              </p>
            </div>
            <Button size="sm" className="gap-1.5" onClick={() => setConvertOpen(true)}>
              <RocketIcon className="size-4" />
              Converter no ERP (Pedido / OS / Faturamento)
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {proposal.status === "rejected" ? (
        <Card className="border-warning/40 bg-warning-soft/40">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangleIcon className="mt-0.5 size-5 shrink-0 text-warning" />
              <div>
                <p className="font-bold text-foreground">
                  Cliente solicitou ajuste em {fmtDateTime(proposal.rejectedAt)}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {proposal.rejectionReason || "Sem motivo detalhado."}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" className="bg-card gap-1.5" onClick={handleCreateRevision} disabled={isPending}>
              <CopyPlusIcon className="size-3.5" />
              Criar Revisão v{proposal.versionNumber + 1}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Coluna Principal (8 cols) */}
        <div className="space-y-4 lg:col-span-8">
          {/* Escopo da Visita */}
          {proposal.scopeSummary ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">
                  Diagnóstico / Levantamento da Visita
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-foreground">
                  {proposal.scopeSummary}
                </p>
              </CardContent>
            </Card>
          ) : null}

          {/* Itens */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-navy">
                Itens do Orçamento ({items.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {oneTimeItems.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-primary">
                    Produtos &amp; Serviços Avulsos
                  </p>
                  <div className="divide-y rounded-lg border">
                    {oneTimeItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.sectionName ? (
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                {item.sectionName}
                              </span>
                            ) : null}
                            <span className="font-semibold text-foreground">
                              {item.description}
                            </span>
                            {item.skuOrCode ? (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                ({item.skuOrCode})
                              </span>
                            ) : null}
                          </div>
                          {item.detailedDescription ? (
                            <p className="whitespace-pre-wrap text-[11px] text-muted-foreground">
                              {item.detailedDescription}
                            </p>
                          ) : null}
                          <p className="text-[11px] text-muted-foreground">
                            {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                            {item.discount > 0 ? ` · desc. -${formatCurrency(item.discount)}` : ""}
                          </p>
                        </div>
                        <span className="font-mono font-bold tabular-nums">
                          {formatCurrency(item.totalPrice)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {recurringItems.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-primary">
                    Serviços Recorrentes (Mensalidade / Contrato)
                  </p>
                  <div className="divide-y rounded-lg border">
                    {recurringItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <p className="font-semibold text-foreground">{item.description}</p>
                          {item.detailedDescription ? (
                            <p className="whitespace-pre-wrap text-[11px] text-muted-foreground">
                              {item.detailedDescription}
                            </p>
                          ) : null}
                          <p className="text-[11px] text-muted-foreground">
                            {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                            {item.billingCycle
                              ? ` · ${CRM_PROPOSAL_CYCLE_LABELS[item.billingCycle] ?? item.billingCycle}`
                              : ""}
                            {item.discount > 0 ? ` · desc. -${formatCurrency(item.discount)}` : ""}
                          </p>
                        </div>
                        <span className="font-mono font-bold text-primary tabular-nums">
                          {formatCurrency(item.totalPrice)}/mês
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Resumo de valores */}
              <div className="space-y-1.5 rounded-lg bg-muted/40 p-4 text-xs">
                {proposal.freightAmount > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Frete / Deslocamento</span>
                    <span className="font-mono">{formatCurrency(proposal.freightAmount)}</span>
                  </div>
                ) : null}
                {proposal.discountAmount > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Desconto comercial aplicado</span>
                    <span className="font-mono">-{formatCurrency(proposal.discountAmount)}</span>
                  </div>
                ) : null}
                {proposal.totalOneTimeAmount > 0 ? (
                  <div className="flex justify-between text-base font-bold text-foreground">
                    <span>Total Avulso</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(proposal.totalOneTimeAmount)}
                    </span>
                  </div>
                ) : null}
                {proposal.totalMrrAmount > 0 ? (
                  <div className="flex justify-between text-base font-bold text-primary">
                    <span>Total Recorrente (MRR)</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(proposal.totalMrrAmount)}/mês
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Condições */}
              <div className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                <p>
                  <strong className="text-foreground">Condição de pagamento:</strong>{" "}
                  {CRM_PROPOSAL_PAYMENT_LABELS[proposal.paymentMethod] ?? proposal.paymentMethod} (
                  {proposal.installmentsCount}x)
                </p>
                {proposal.deliveryTerms ? (
                  <p>
                    <strong className="text-foreground">Prazo de entrega / execução:</strong>{" "}
                    {proposal.deliveryTerms}
                  </p>
                ) : null}
                {proposal.warrantyTerms ? (
                  <p>
                    <strong className="text-foreground">Garantia:</strong> {proposal.warrantyTerms}
                  </p>
                ) : null}
                {proposal.paymentTerms ? (
                  <p className="whitespace-pre-wrap">{proposal.paymentTerms}</p>
                ) : null}
                {proposal.notes ? (
                  <p className="whitespace-pre-wrap border-t pt-2">{proposal.notes}</p>
                ) : null}
              </div>

              {proposal.internalNotes ? (
                <div className="rounded-lg border border-dashed bg-muted/20 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-muted-foreground">
                    <LockIcon className="size-3.5" />
                    Notas internas (ocultas para o cliente)
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-foreground">
                    {proposal.internalNotes}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Documentos ERP já vinculados */}
          {erpProgress.links.length > 0 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">
                  Documentos já gerados no ERP ({erpProgress.links.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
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
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Coluna Direita (4 cols): Link, Rastreamento, Histórico de Envios, Margem, Versões */}
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-navy">Status &amp; Link Interativo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Situação</span>
                <span className="rounded-full bg-accent px-2.5 py-0.5 font-semibold text-navy">
                  {statusLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Validade</span>
                <span className="font-medium">{fmtYmd(proposal.validUntil)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Visualizações</span>
                <span className="inline-flex items-center gap-1 font-semibold text-primary">
                  <EyeIcon className="size-3.5" />
                  {proposal.viewCount}x
                </span>
              </div>
              {proposal.lastViewedAt ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Última abertura</span>
                  <span>{fmtDateTime(proposal.lastViewedAt)}</span>
                </div>
              ) : null}
              {proposal.acceptedAt ? (
                <div className="rounded-md bg-success-soft/50 p-2.5 text-[11px] text-success">
                  <p className="font-semibold">Aprovada por {proposal.acceptedByName}</p>
                  <p>{fmtDateTime(proposal.acceptedAt)}</p>
                  {proposal.acceptedByDocument ? <p>Doc: {proposal.acceptedByDocument}</p> : null}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-1.5 border-t pt-2.5">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2.5 text-xs"
                  onClick={handleCopyLink}
                >
                  {copied ? (
                    <>
                      <CheckIcon className="size-3.5 text-success" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" />
                      Copiar Link
                    </>
                  )}
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs" asChild>
                  <a
                    href={`/proposta/${proposal.publicToken}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLinkIcon className="size-3.5" />
                    Abrir Portal
                  </a>
                </Button>
                <Button size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs" asChild>
                  <a
                    href={`/api/public/proposals/${proposal.publicToken}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileDownIcon className="size-3.5" />
                    PDF
                  </a>
                </Button>
              </div>

              <div className="border-t pt-2.5">
                <Link
                  href={`/crm/opportunities/${opportunity.id}`}
                  className="font-medium text-primary hover:underline"
                >
                  Abrir negociação no CRM →
                </Link>
              </div>
            </CardContent>
          </Card>

          {marginSummary ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">Margem Estimada (Interno)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                <div className="flex justify-between text-muted-foreground">
                  <span>Receita produtos ({marginSummary.count} item/ns)</span>
                  <span className="font-mono">{formatCurrency(marginSummary.revenue)}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Custo snapshot</span>
                  <span className="font-mono">{formatCurrency(marginSummary.cost)}</span>
                </div>
                <div className="flex justify-between border-t pt-1.5 font-semibold">
                  <span>Lucro bruto</span>
                  <span
                    className={`font-mono ${
                      marginSummary.pct >= 25
                        ? "text-success"
                        : marginSummary.pct >= 10
                          ? "text-warning"
                          : "text-destructive"
                    }`}
                  >
                    {formatCurrency(marginSummary.profit)} ({marginSummary.pct}%)
                  </span>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Histórico de Envios */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-navy">
                Histórico de Envios ({communications.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {communications.length === 0 ? (
                <p className="text-muted-foreground">
                  Nenhum envio registrado ainda. Clique em <strong>Enviar ao Cliente</strong> para
                  disparar por e-mail ou WhatsApp.
                </p>
              ) : (
                communications.map((c) => (
                  <div key={c.id} className="rounded-md border bg-muted/20 p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                        {c.channel === "email" ? (
                          <MailIcon className="size-3.5 text-primary" />
                        ) : (
                          <MessageCircleIcon className="size-3.5 text-success" />
                        )}
                        {c.channel === "email" ? "E-mail" : "WhatsApp"}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          c.status === "sent"
                            ? "bg-success-soft text-success"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {c.status === "sent" ? "Enviado" : "Falha"}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-foreground">{c.recipient}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {fmtDateTime(c.sentAt)}
                      {c.includePdfAttachment ? " · PDF anexo" : " · Link interativo"}
                    </p>
                    {c.errorMessage ? (
                      <p className="text-[10px] text-destructive">{c.errorMessage}</p>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Versões da mesma negociação */}
          {siblingVersions.length > 1 ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">
                  Revisões desta Negociação ({siblingVersions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                {siblingVersions.map((v) => (
                  <Link
                    key={v.id}
                    href={`/crm/proposals/${v.id}`}
                    className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 transition ${
                      v.id === proposal.id
                        ? "border-primary bg-accent/35 font-semibold text-navy"
                        : "hover:bg-muted/40"
                    }`}
                  >
                    <span className="font-mono">{v.code}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {CRM_PROPOSAL_STATUS_LABELS[
                        v.status as keyof typeof CRM_PROPOSAL_STATUS_LABELS
                      ] ?? v.status}
                    </span>
                  </Link>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      <ProposalSendDialog
        open={sendOpen}
        onOpenChange={setSendOpen}
        proposal={{
          id: proposal.id,
          code: proposal.code,
          title: proposal.title,
          publicToken: proposal.publicToken,
          totalOneTimeAmount: proposal.totalOneTimeAmount,
          totalMrrAmount: proposal.totalMrrAmount,
          validUntil: proposal.validUntil,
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

      {account.clientId ? (
        <ConvertProposalErpDialog
          open={convertOpen}
          onOpenChange={setConvertOpen}
          opportunity={{ id: opportunity.id, title: opportunity.title }}
          clientId={account.clientId}
          proposal={{
            id: proposal.id,
            code: proposal.code,
            title: proposal.title,
            oneTimeSubtotal: proposal.oneTimeSubtotal,
            freightAmount: proposal.freightAmount,
            discountAmount: proposal.discountAmount,
            mrrDiscountAmount: proposal.mrrDiscountAmount,
            totalOneTimeAmount: proposal.totalOneTimeAmount,
            totalMrrAmount: proposal.totalMrrAmount,
            paymentMethod: proposal.paymentMethod,
            installmentsCount: proposal.installmentsCount,
            scopeSummary: proposal.scopeSummary,
          }}
          items={items}
          existingLinks={erpProgress.links}
          canCreateSalesOrder={canCreateSalesOrder}
          canCreateServiceOrder={canCreateServiceOrder}
          canCreateDirectReceivables={canCreateDirectReceivables}
          canCreateContract={canCreateContract}
          onCompleted={(msg) => setFeedback(msg)}
        />
      ) : null}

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
          normalizedDocument: account.normalizedDocument || proposal.acceptedByDocument,
        }}
        onSuccess={() => {
          setFeedback("Venda marcada como ganha! Agora você pode converter os itens no ERP.");
          router.refresh();
        }}
      />
    </div>
  );
}
