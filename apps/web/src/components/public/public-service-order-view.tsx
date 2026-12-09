"use client";

import type {
  ServiceOrderBillingMode,
  ServiceOrderItemApprovalStatus,
  ServiceOrderPriority,
  ServiceOrderStatus,
} from "@facila/shared";
import {
  AlertTriangleIcon,
  CalendarClockIcon,
  CameraIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  ClockIcon,
  CreditCardIcon,
  DownloadIcon,
  FileSignatureIcon,
  MapPinIcon,
  NavigationIcon,
  PackageIcon,
  ShieldCheckIcon,
  StarIcon,
  UserCheckIcon,
  WrenchIcon,
  XCircleIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  submitPublicQuoteDecisionAction,
  submitPublicRatingAction,
} from "@/actions/service-orders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { formatCnpj, formatCpf } from "@/lib/format-document";
import {
  serviceOrderBillingModeLabels,
  serviceOrderPriorityLabels,
  serviceOrderStatusBadgeClasses,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";
import type { ServiceOrderChecklistEntry } from "@/server/db/schema";

export type PublicServiceOrderViewProps = {
  token: string;
  company: {
    name: string;
    legalName: string | null;
    document: string | null;
    email: string | null;
    phone: string | null;
    logoUrl: string | null;
  };
  client: {
    name: string;
    document: string | null;
  };
  addressLabel: string | null;
  typeName: string | null;
  technicianName: string | null;
  order: {
    code: string;
    title: string;
    description: string | null;
    status: ServiceOrderStatus;
    priority: ServiceOrderPriority;
    createdAt: string;
    scheduledStartAt: string | null;
    enRouteAt: string | null;
    checkedInAt: string | null;
    completedAt: string | null;
    laborMinutes: number | null;
    quoteApprovedAt: string | null;
    quoteApprovedByName: string | null;
    quoteRejectionReason: string | null;
    technicalReport: string | null;
    customerSummary: string | null;
    customerSignedAt: string | null;
    customerSignedByName: string | null;
    customerSignatureDataUrl: string | null;
    customerRating: number | null;
    customerFeedback: string | null;
  };
  items: Array<{
    id: string;
    itemKind: "product" | "service";
    description: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    serialNumbers: string[];
    billingMode: ServiceOrderBillingMode;
    approvalStatus: ServiceOrderItemApprovalStatus;
  }>;
  checklists: Array<{
    id: string;
    title: string;
    items: ServiceOrderChecklistEntry[];
    completedCount: number;
    totalCount: number;
    hasNonConformity: boolean;
  }>;
  events: Array<{
    id: string;
    eventType: string;
    actorLabel: string | null;
    message: string;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    kind: string;
    fileName: string;
    mimeType: string;
    caption: string | null;
    createdAt: string;
    url: string;
  }>;
  paymentLink: {
    token: string;
    amount: number;
    status: "pending" | "partially_paid" | "paid" | "canceled";
    dueDateYmd: string;
  } | null;
};

const STEPPER_STEPS = [
  { key: "open", label: "Aberta" },
  { key: "scheduled", label: "Agendada" },
  { key: "en_route", label: "A Caminho" },
  { key: "in_progress", label: "Em Execução" },
  { key: "completed", label: "Concluída" },
] as const;

const ATTACHMENT_KIND_LABELS: Record<string, string> = {
  before: "Antes",
  during: "Durante",
  after: "Depois",
  evidence: "Evidência",
  document: "Documento",
  audio: "Áudio",
};

const RATING_LABELS: Record<number, string> = {
  1: "Muito ruim",
  2: "Ruim",
  3: "Regular",
  4: "Bom",
  5: "Excelente!",
};

function formatTaxId(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 14) return formatCnpj(digits);
  if (digits.length === 11) return formatCpf(digits);
  return raw;
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

function getStepIndex(status: ServiceOrderStatus): number {
  switch (status) {
    case "open":
    case "quote_pending":
      return 0;
    case "scheduled":
      return 1;
    case "en_route":
      return 2;
    case "in_progress":
    case "awaiting_parts":
    case "awaiting_approval":
      return 3;
    case "completed":
    case "invoiced":
      return 4;
    case "canceled":
      return -1;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TC";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function PublicServiceOrderView({
  token,
  company,
  client,
  addressLabel,
  typeName,
  technicianName,
  order,
  items,
  checklists,
  events,
  attachments,
  paymentLink,
}: PublicServiceOrderViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  // Quote approval state
  const [approverName, setApproverName] = useState(client.name);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [quoteMessage, setQuoteMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Rating state
  const [selectedRating, setSelectedRating] = useState<number>(order.customerRating ?? 5);
  const [ratingFeedback, setRatingFeedback] = useState(order.customerFeedback ?? "");
  const [ratingMessage, setRatingMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Photo lightbox state
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    caption: string | null;
    fileName: string;
  } | null>(null);

  const companyDoc = formatTaxId(company.document);
  const clientDoc = formatTaxId(client.document);
  const safeLogoUrl =
    company.logoUrl && /^https?:\/\//i.test(company.logoUrl) ? company.logoUrl : null;

  const isWaitingApproval =
    order.status === "quote_pending" || order.status === "awaiting_approval";
  const isFinished = order.status === "completed" || order.status === "invoiced";
  const activeStepIndex = getStepIndex(order.status);

  const billableTotal = items.reduce((acc, item) => {
    const isBillable =
      item.billingMode === "billable_now" || item.billingMode === "billable_next_cycle";
    if (isBillable && item.approvalStatus !== "rejected") {
      return acc + item.totalPrice;
    }
    return acc;
  }, 0);

  const pendingExtraTotal = items.reduce((acc, item) => {
    const isBillable =
      item.billingMode === "billable_now" || item.billingMode === "billable_next_cycle";
    if (isBillable && item.approvalStatus === "pending_customer") {
      return acc + item.totalPrice;
    }
    return acc;
  }, 0);

  const imageAttachments = attachments.filter((a) => a.mimeType.startsWith("image/"));
  const encodedToken = encodeURIComponent(token);

  function handleQuoteDecision(decision: "approve" | "reject") {
    setQuoteMessage(null);
    startTransition(async () => {
      const result = await submitPublicQuoteDecisionAction({
        token,
        decision,
        approverName: approverName.trim(),
        reason: decision === "reject" ? rejectionReason.trim() || undefined : undefined,
      });

      if (result.error) {
        setQuoteMessage({ type: "error", text: result.error });
        return;
      }

      setQuoteMessage({
        type: "success",
        text:
          decision === "approve"
            ? "Aprovação registrada com sucesso! Nossa equipe já foi notificada."
            : "Recusa registrada com sucesso.",
      });
      setShowRejectBox(false);
      router.refresh();
    });
  }

  function handleRatingSubmit(e: React.FormEvent) {
    e.preventDefault();
    setRatingMessage(null);
    startTransition(async () => {
      const result = await submitPublicRatingAction({
        token,
        rating: selectedRating,
        feedback: ratingFeedback.trim() || undefined,
      });

      if (result.error) {
        setRatingMessage({ type: "error", text: result.error });
        return;
      }

      setRatingMessage({
        type: "success",
        text: "Muito obrigado pela sua avaliação!",
      });
      router.refresh();
    });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Cabeçalho white-label institucional em Navy + borda Sky */}
      <header className="border-b-4 border-sky bg-navy text-white">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {safeLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={safeLogoUrl}
                alt={company.name}
                className="max-h-11 max-w-[180px] rounded bg-white/95 object-contain p-1"
              />
            ) : null}
            <div>
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                {company.legalName || company.name}
              </h1>
              <p className="text-xs text-white/75">
                {[companyDoc ? `CNPJ/CPF ${companyDoc}` : null, company.phone, company.email]
                  .filter(Boolean)
                  .join(" · ") || "Acompanhamento de Ordem de Serviço"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-white/15 px-2.5 py-1 font-mono text-xs font-bold tracking-wide text-white">
              {order.code}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white">
              <ShieldCheckIcon className="size-3.5 text-sky" aria-hidden="true" />
              {serviceOrderStatusLabels[order.status]}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8">
        {/* Card Principal: Título, Progresso e Ações Rápidas */}
        <Card className="overflow-hidden border-border shadow-sm">
          <CardHeader className="space-y-3 pb-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${serviceOrderStatusBadgeClasses[order.status]}`}
                  >
                    {serviceOrderStatusLabels[order.status]}
                  </span>
                  {typeName ? (
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {typeName}
                    </span>
                  ) : null}
                  <span className="text-xs text-muted-foreground">
                    Prioridade: {serviceOrderPriorityLabels[order.priority]}
                  </span>
                </div>
                <CardTitle className="text-xl text-navy">{order.title}</CardTitle>
                <CardDescription>
                  Cliente: <strong className="text-foreground">{client.name}</strong>
                  {clientDoc ? ` (${clientDoc})` : ""} · Aberta em {formatDateTime(order.createdAt)}
                </CardDescription>
              </div>
            </div>

            {addressLabel ? (
              <div className="flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                <MapPinIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{addressLabel}</span>
              </div>
            ) : null}
          </CardHeader>

          <CardContent className="space-y-5 border-t bg-muted/20 pt-5">
            {order.status === "canceled" ? (
              <div className="flex items-start gap-3 rounded-xl border bg-muted p-4 text-muted-foreground">
                <XCircleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-foreground">Ordem de serviço cancelada</p>
                  <p className="text-xs">
                    {order.quoteRejectionReason ||
                      "Este atendimento foi encerrado sem execução."}
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Andamento em tempo real
                </p>
                <ol className="grid grid-cols-5 gap-1.5 sm:gap-2">
                  {STEPPER_STEPS.map((step, index) => {
                    const isDone = activeStepIndex > index;
                    const isCurrent = activeStepIndex === index;
                    return (
                      <li key={step.key} className="flex flex-col items-center text-center">
                        <div
                          className={`mb-1.5 flex size-7 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                            isDone
                              ? "bg-success text-white"
                              : isCurrent
                                ? "bg-primary text-white ring-4 ring-primary/15"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {isDone ? (
                            <CheckCircle2Icon className="size-4" aria-hidden="true" />
                          ) : (
                            index + 1
                          )}
                        </div>
                        <span
                          className={`text-[11px] leading-tight sm:text-xs ${
                            isCurrent
                              ? "font-semibold text-navy"
                              : isDone
                                ? "font-medium text-foreground"
                                : "text-muted-foreground"
                          }`}
                        >
                          {step.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* Identificação do Técnico (tranquilidade & segurança para o cliente) */}
            {technicianName ? (
              <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
                    {getInitials(technicianName)}
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                      <UserCheckIcon className="size-3.5" aria-hidden="true" />
                      Técnico credenciado
                    </p>
                    <p className="font-semibold text-foreground">{technicianName}</p>
                    <p className="text-xs text-muted-foreground">
                      {order.status === "en_route" && order.enRouteAt
                        ? `A caminho do local desde ${formatDateTime(order.enRouteAt)}`
                        : order.checkedInAt && !order.completedAt
                          ? `Em atendimento no local desde ${formatDateTime(order.checkedInAt)}`
                          : order.completedAt
                            ? `Atendimento concluído em ${formatDateTime(order.completedAt)}`
                            : order.scheduledStartAt
                              ? `Visita prevista para ${formatDateTime(order.scheduledStartAt)}`
                              : "Responsável designado para seu atendimento"}
                    </p>
                  </div>
                </div>

                {order.status === "en_route" ? (
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                    <NavigationIcon className="size-3.5" aria-hidden="true" />
                    Em deslocamento
                  </span>
                ) : order.scheduledStartAt && !order.checkedInAt ? (
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-sky/30 px-3 py-1 text-xs font-semibold text-navy">
                    <CalendarClockIcon className="size-3.5" aria-hidden="true" />
                    {formatDateTime(order.scheduledStartAt)}
                  </span>
                ) : null}
              </div>
            ) : order.scheduledStartAt ? (
              <div className="flex items-center gap-2.5 rounded-xl border bg-white px-4 py-3 text-sm">
                <CalendarClockIcon className="size-4 text-primary" aria-hidden="true" />
                <span>
                  Visita agendada para{" "}
                  <strong className="text-navy">
                    {formatDateTime(order.scheduledStartAt)}
                  </strong>
                </span>
              </div>
            ) : null}

            {/* Barra de ações rápidas: PDF do Laudo + 2ª Via / Pagamento */}
            <div className="flex flex-wrap gap-2.5 pt-1">
              <Button asChild variant="outline" className="gap-2 bg-white">
                <a
                  href={`/api/public/service-orders/${encodedToken}/report.pdf`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <DownloadIcon className="size-4" aria-hidden="true" />
                  Baixar Laudo Técnico (PDF)
                </a>
              </Button>

              {paymentLink ? (
                <Button asChild className="gap-2">
                  <Link href={`/cobranca/${encodeURIComponent(paymentLink.token)}`}>
                    <CreditCardIcon className="size-4" aria-hidden="true" />
                    {paymentLink.status === "paid"
                      ? "Ver recibo / fatura paga"
                      : `Pagar fatura (${formatCurrency(paymentLink.amount)} · venc. ${formatDate(paymentLink.dueDateYmd)})`}
                  </Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Card de Aprovação 1-Clique de Orçamento ou Adicional em Campo */}
        {isWaitingApproval ? (
          <Card className="border-2 border-primary bg-white shadow-md">
            <CardHeader className="bg-primary/5 pb-4">
              <div className="flex items-start gap-3">
                <AlertTriangleIcon
                  className="mt-0.5 size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div>
                  <CardTitle className="text-base text-navy">
                    {order.status === "awaiting_approval"
                      ? "Aprovação de item adicional em campo"
                      : "Orçamento aguardando sua aprovação"}
                  </CardTitle>
                  <CardDescription>
                    Revise os itens abaixo e aprove com 1 clique para autorizar a execução
                    imediata.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              {items.length > 0 ? (
                <div className="divide-y rounded-lg border">
                  {items
                    .filter((i) => i.approvalStatus !== "rejected")
                    .map((item) => {
                      const isBillable =
                        item.billingMode === "billable_now" ||
                        item.billingMode === "billable_next_cycle";
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${
                            item.approvalStatus === "pending_customer" ? "bg-warning-soft/50" : ""
                          }`}
                        >
                          <div>
                            <p className="font-medium text-foreground">
                              {item.description}
                              {item.approvalStatus === "pending_customer" ? (
                                <span className="ml-2 rounded bg-warning-soft px-1.5 py-0.5 text-[10px] font-semibold text-warning-foreground">
                                  Adicional
                                </span>
                              ) : null}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {item.quantity} {item.unit} ·{" "}
                              {serviceOrderBillingModeLabels[item.billingMode]}
                            </p>
                          </div>
                          <span className="shrink-0 font-semibold text-navy">
                            {isBillable ? formatCurrency(item.totalPrice) : "Coberto"}
                          </span>
                        </div>
                      );
                    })}
                </div>
              ) : null}

              <div className="flex items-center justify-between rounded-lg bg-muted/60 px-4 py-3">
                <span className="text-sm font-medium text-muted-foreground">
                  {order.status === "awaiting_approval" && pendingExtraTotal > 0
                    ? "Total do adicional pendente"
                    : "Valor total estimado"}
                </span>
                <span className="text-lg font-bold text-navy">
                  {formatCurrency(
                    order.status === "awaiting_approval" && pendingExtraTotal > 0
                      ? pendingExtraTotal
                      : billableTotal,
                  )}
                </span>
              </div>

              <div className="space-y-2">
                <Label htmlFor="approverName">Seu nome completo para registro digital</Label>
                <Input
                  id="approverName"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Ex.: Maria Oliveira"
                  disabled={isPending}
                />
              </div>

              {showRejectBox ? (
                <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <Label htmlFor="rejectionReason">Motivo da recusa (opcional)</Label>
                  <textarea
                    id="rejectionReason"
                    rows={2}
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Conte rapidamente o motivo ou se prefere reagendar..."
                    disabled={isPending}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={isPending || approverName.trim().length < 2}
                      onClick={() => handleQuoteDecision("reject")}
                    >
                      Confirmar recusa
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setShowRejectBox(false)}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <Button
                    type="button"
                    className="flex-1 gap-2"
                    disabled={isPending || approverName.trim().length < 2}
                    onClick={() => handleQuoteDecision("approve")}
                  >
                    <CheckCircle2Icon className="size-4" aria-hidden="true" />
                    {isPending ? "Registrando..." : "Aprovar orçamento agora"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => setShowRejectBox(true)}
                  >
                    Recusar
                  </Button>
                </div>
              )}

              {quoteMessage ? (
                <p
                  className={`text-xs font-medium ${
                    quoteMessage.type === "error" ? "text-destructive" : "text-success"
                  }`}
                >
                  {quoteMessage.text}
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : order.quoteApprovedAt ? (
          <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success-soft p-4 text-success">
            <CheckCircle2Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="text-sm">
              <p className="font-semibold">Orçamento aprovado digitalmente</p>
              <p className="text-xs opacity-90">
                Confirmado por <strong>{order.quoteApprovedByName || "Cliente"}</strong> em{" "}
                {formatDateTime(order.quoteApprovedAt)}.
              </p>
            </div>
          </div>
        ) : null}

        {/* Solicitação Inicial e Laudo Técnico */}
        {order.description || order.customerSummary || order.technicalReport ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <WrenchIcon className="size-4 text-primary" aria-hidden="true" />
                Detalhes & Laudo Técnico
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {order.description ? (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Relato inicial
                  </p>
                  <p className="whitespace-pre-line text-foreground">{order.description}</p>
                </div>
              ) : null}

              {order.customerSummary || order.technicalReport ? (
                <div className="rounded-lg border border-sky/50 bg-sky/10 p-3.5">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-navy">
                    Serviço executado
                  </p>
                  <p className="whitespace-pre-line text-foreground">
                    {order.customerSummary || order.technicalReport}
                  </p>
                  {order.laborMinutes ? (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <ClockIcon className="size-3.5" aria-hidden="true" />
                      Tempo técnico registrado: {order.laborMinutes} min
                    </p>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* Peças, Equipamentos e Serviços */}
        {items.length > 0 ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <PackageIcon className="size-4 text-primary" aria-hidden="true" />
                Peças, Equipamentos e Serviços
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="divide-y rounded-lg border">
                {items.map((item) => {
                  const isBillable =
                    item.billingMode === "billable_now" ||
                    item.billingMode === "billable_next_cycle";
                  const isRejected = item.approvalStatus === "rejected";
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col gap-1 px-3.5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
                        isRejected ? "bg-muted/40 opacity-60 line-through" : ""
                      }`}
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-foreground">{item.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} ·{" "}
                          {serviceOrderBillingModeLabels[item.billingMode]}
                          {item.serialNumbers.length > 0
                            ? ` · S/N: ${item.serialNumbers.join(", ")}`
                            : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-semibold text-navy">
                        {isRejected
                          ? "Recusado"
                          : isBillable
                            ? formatCurrency(item.totalPrice)
                            : "Sem cobrança avulsa"}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between rounded-lg bg-muted/50 px-3.5 py-2.5 text-sm">
                <span className="font-medium text-muted-foreground">Total faturável</span>
                <span className="text-base font-bold text-navy">
                  {formatCurrency(billableTotal)}
                </span>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Checklists Executados */}
        {checklists.length > 0 ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <ClipboardCheckIcon className="size-4 text-primary" aria-hidden="true" />
                Inspeção & Checklists Técnicos
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {checklists.map((checklist) => (
                <div key={checklist.id} className="space-y-2 rounded-lg border p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-navy">{checklist.title}</h3>
                    <span className="text-xs font-medium text-muted-foreground">
                      {checklist.completedCount}/{checklist.totalCount} verificado(s)
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {checklist.items.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-start justify-between gap-3 text-xs"
                      >
                        <span className="text-foreground">
                          {entry.label}
                          {entry.note ? (
                            <span className="block text-muted-foreground">
                              Obs.: {entry.note}
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={`shrink-0 rounded px-2 py-0.5 font-semibold ${
                            entry.status === "ok"
                              ? "bg-success-soft text-success"
                              : entry.status === "fail"
                                ? "bg-destructive/10 text-destructive"
                                : entry.status === "na"
                                  ? "bg-muted text-muted-foreground"
                                  : "bg-muted/60 text-muted-foreground"
                          }`}
                        >
                          {entry.status === "ok"
                            ? "OK"
                            : entry.status === "fail"
                              ? "Atenção"
                              : entry.status === "na"
                                ? "N/A"
                                : "Pendente"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {/* Galeria de Evidências Fotográficas (Apenas públicas) */}
        {imageAttachments.length > 0 ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <CameraIcon className="size-4 text-primary" aria-hidden="true" />
                Evidências Fotográficas ({imageAttachments.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {imageAttachments.map((photo) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() =>
                      setLightboxPhoto({
                        url: photo.url,
                        caption: photo.caption,
                        fileName: photo.fileName,
                      })
                    }
                    className="group overflow-hidden rounded-lg border bg-muted/30 text-left transition hover:border-primary"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.url}
                      alt={photo.caption || photo.fileName}
                      className="h-36 w-full object-cover transition group-hover:scale-[1.02]"
                    />
                    <div className="space-y-0.5 p-2">
                      <span className="inline-block rounded bg-navy/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-navy">
                        {ATTACHMENT_KIND_LABELS[photo.kind] ?? photo.kind}
                      </span>
                      {photo.caption ? (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {photo.caption}
                        </p>
                      ) : null}
                    </div>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Assinatura Digital Coletada */}
        {order.customerSignedAt && order.customerSignatureDataUrl ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <FileSignatureIcon className="size-4 text-primary" aria-hidden="true" />
                Aceite e Assinatura Digital
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                <p className="font-semibold text-foreground">
                  {order.customerSignedByName || "Responsável no local"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Assinado em {formatDateTime(order.customerSignedAt)}
                </p>
              </div>
              <div className="rounded-lg border bg-white p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={order.customerSignatureDataUrl}
                  alt="Assinatura do responsável"
                  className="h-16 max-w-[220px] object-contain"
                />
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Avaliação 1-Clique do Atendimento (CSAT) */}
        {isFinished ? (
          <Card className="border-primary/25">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <StarIcon className="size-4 text-primary" aria-hidden="true" />
                {order.customerRating
                  ? "Sua avaliação do atendimento"
                  : "Como foi o nosso atendimento?"}
              </CardTitle>
              <CardDescription>
                {order.customerRating
                  ? "Obrigado por compartilhar sua experiência com nossa equipe."
                  : "Leva menos de 10 segundos e nos ajuda a manter o padrão de qualidade."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {order.customerRating ? (
                <div className="space-y-2 rounded-lg bg-success-soft/60 p-4">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <StarIcon
                        key={star}
                        className={`size-5 ${
                          star <= order.customerRating!
                            ? "fill-primary text-primary"
                            : "text-muted-foreground/30"
                        }`}
                      />
                    ))}
                    <span className="ml-2 text-sm font-semibold text-navy">
                      {order.customerRating}/5 · {RATING_LABELS[order.customerRating]}
                    </span>
                  </div>
                  {order.customerFeedback ? (
                    <p className="text-sm italic text-foreground">
                      “{order.customerFeedback}”
                    </p>
                  ) : null}
                </div>
              ) : (
                <form onSubmit={handleRatingSubmit} className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setSelectedRating(star)}
                        className="rounded-lg p-1.5 transition hover:bg-muted"
                        aria-label={`Avaliar com ${star} estrela(s)`}
                      >
                        <StarIcon
                          className={`size-8 transition ${
                            star <= selectedRating
                              ? "fill-primary text-primary"
                              : "text-muted-foreground/35"
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-1 text-sm font-semibold text-navy">
                      {RATING_LABELS[selectedRating]}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="ratingFeedback">Comentário (opcional)</Label>
                    <textarea
                      id="ratingFeedback"
                      rows={2}
                      value={ratingFeedback}
                      onChange={(e) => setRatingFeedback(e.target.value)}
                      placeholder="Elogios, sugestões ou observações sobre o técnico..."
                      disabled={isPending}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>

                  <Button type="submit" disabled={isPending}>
                    {isPending ? "Enviando..." : "Enviar avaliação"}
                  </Button>

                  {ratingMessage ? (
                    <p
                      className={`text-xs font-medium ${
                        ratingMessage.type === "error"
                          ? "text-destructive"
                          : "text-success"
                      }`}
                    >
                      {ratingMessage.text}
                    </p>
                  ) : null}
                </form>
              )}
            </CardContent>
          </Card>
        ) : null}

        {/* Linha do Tempo Pública */}
        {events.length > 0 ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <ClockIcon className="size-4 text-primary" aria-hidden="true" />
                Histórico do Atendimento
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="relative space-y-4 border-l-2 border-border pl-4">
                {events.map((event) => (
                  <li key={event.id} className="relative">
                    <span className="absolute -left-[21px] top-1 size-2.5 rounded-full bg-primary ring-4 ring-white" />
                    <p className="text-sm text-foreground">{event.message}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(event.createdAt)}
                      {event.actorLabel ? ` · ${event.actorLabel}` : ""}
                    </p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ) : null}

        <footer className="pb-8 pt-2 text-center text-xs text-muted-foreground">
          <p>
            Portal de acompanhamento seguro ·{" "}
            <strong className="text-foreground">{company.name}</strong>
          </p>
          <p className="mt-1">
            Este link é privado e exclusivo para o acompanhamento da Ordem de Serviço{" "}
            {order.code}.
          </p>
        </footer>
      </main>

      {/* Lightbox simples para evidências fotográficas */}
      {lightboxPhoto ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-h-[90vh] max-w-3xl overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.caption || lightboxPhoto.fileName}
              className="max-h-[75vh] w-full object-contain bg-black"
            />
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <p className="text-sm text-foreground">
                {lightboxPhoto.caption || lightboxPhoto.fileName}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLightboxPhoto(null)}
              >
                Fechar
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
