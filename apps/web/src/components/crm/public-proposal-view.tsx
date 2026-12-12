"use client";

import { useState } from "react";
import {
  CheckCircle2Icon,
  ClockIcon,
  FileDownIcon,
  MessageSquareWarningIcon,
  ShieldCheckIcon,
  TruckIcon,
  UserCheckIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  computeInstallmentAmounts,
  CRM_PROPOSAL_CYCLE_LABELS,
  CRM_PROPOSAL_PAYMENT_LABELS,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";

type PublicProposalViewProps = {
  token: string;
  company: {
    name: string;
    legalName: string | null;
    email: string | null;
    phone: string | null;
    logoUrl?: string | null;
  };
  seller?: {
    name: string | null;
    email: string | null;
  };
  customerName: string;
  proposal: {
    code: string;
    title: string;
    status: string;
    validUntil: string | null;
    freightAmount: number;
    totalOneTimeAmount: number;
    totalMrrAmount: number;
    discountAmount: number;
    paymentMethod: string;
    installmentsCount: number;
    paymentTerms: string | null;
    scopeSummary: string | null;
    deliveryTerms: string | null;
    warrantyTerms: string | null;
    notes: string | null;
    acceptedAt: string | null;
    acceptedByName: string | null;
    rejectionReason: string | null;
  };
  items: Array<{
    id: string;
    billingKind: "one_time" | "recurring";
    sectionName: string | null;
    description: string;
    detailedDescription: string | null;
    unit: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    totalPrice: number;
    billingCycle: string | null;
  }>;
  isExpired: boolean;
};

export function PublicProposalView({
  token,
  company,
  seller,
  customerName,
  proposal,
  items,
  isExpired,
}: PublicProposalViewProps) {
  const [status, setStatus] = useState(proposal.status);
  const [acceptedByName, setAcceptedByName] = useState(proposal.acceptedByName ?? "");
  const [acceptedByDocument, setAcceptedByDocument] = useState("");
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const oneTimeItems = items.filter((i) => i.billingKind === "one_time");
  const recurringItems = items.filter((i) => i.billingKind === "recurring");
  const canRespond = !isExpired && status !== "accepted" && status !== "superseded";
  const installments =
    proposal.totalOneTimeAmount > 0 && proposal.installmentsCount > 1
      ? computeInstallmentAmounts(proposal.totalOneTimeAmount, proposal.installmentsCount)
      : null;

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const resp = await fetch(`/api/public/proposals/${encodeURIComponent(token)}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "accept",
          acceptedByName,
          acceptedByDocument,
        }),
      });
      const json = (await resp.json()) as { success?: boolean; error?: string };
      if (!resp.ok || !json.success) {
        setError(json.error || "Não foi possível registrar a aprovação.");
        return;
      }
      setStatus("accepted");
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const resp = await fetch(`/api/public/proposals/${encodeURIComponent(token)}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "reject",
          reason: rejectReason,
        }),
      });
      const json = (await resp.json()) as { success?: boolean; error?: string };
      if (!resp.ok || !json.success) {
        setError(json.error || "Não foi possível enviar sua solicitação.");
        return;
      }
      setStatus("rejected");
      setRejectMode(false);
    } catch {
      setError("Falha de conexão. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background py-6 px-4">
      <div className="mx-auto max-w-3xl space-y-5">
        {/* Cabeçalho institucional */}
        <header className="rounded-xl bg-navy p-6 text-primary-foreground shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              {company.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={company.logoUrl}
                  alt={company.name}
                  className="mb-2 max-h-10 max-w-44 rounded bg-card/95 object-contain px-2 py-1"
                />
              ) : null}
              <p className="text-xs uppercase tracking-wider text-sky">Proposta / Orçamento</p>
              <h1 className="text-xl font-bold">{company.name}</h1>
              <p className="text-xs text-primary-foreground/75">
                {[company.legalName, company.phone, company.email].filter(Boolean).join(" · ")}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block rounded-md bg-primary-foreground/15 px-3 py-1 font-mono text-xs font-semibold">
                {proposal.code}
              </span>
              {proposal.validUntil ? (
                <p className="mt-1.5 text-xs text-sky">Validade: {proposal.validUntil}</p>
              ) : null}
            </div>
          </div>
        </header>

        {/* Status banner */}
        {status === "accepted" ? (
          <div className="flex items-center gap-3 rounded-xl border border-success/40 bg-success-soft p-4 text-sm text-success">
            <CheckCircle2Icon className="size-6 shrink-0" />
            <div>
              <p className="font-bold">Proposta aprovada com sucesso!</p>
              <p className="text-xs">
                Aprovação registrada{acceptedByName ? ` por ${acceptedByName}` : ""}. Nossa equipe
                já foi notificada para dar sequência ao atendimento.
              </p>
            </div>
          </div>
        ) : status === "superseded" ? (
          <div className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-xs text-warning">
            Esta versão da proposta foi substituída por uma revisão mais recente. Solicite o link
            atualizado ao consultor.
          </div>
        ) : isExpired ? (
          <div className="flex items-center gap-2 rounded-xl border border-warning/40 bg-warning-soft p-4 text-xs text-warning">
            <ClockIcon className="size-4 shrink-0" />
            O prazo de validade desta proposta expirou. Fale com {company.name} para atualizar os
            valores.
          </div>
        ) : status === "rejected" ? (
          <div className="rounded-xl border border-primary/30 bg-accent/40 p-4 text-xs text-foreground">
            Sua solicitação de ajuste foi enviada para {company.name}. Em breve retornaremos com uma
            nova versão.
          </div>
        ) : null}

        {/* Detalhes */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="text-lg text-navy">{proposal.title}</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                Preparada para <strong className="text-foreground">{customerName}</strong>
              </p>
            </div>
            <Button size="sm" variant="outline" className="shrink-0 gap-1.5" asChild>
              <a
                href={`/api/public/proposals/${encodeURIComponent(token)}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileDownIcon className="size-4" />
                Baixar PDF
              </a>
            </Button>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Diagnóstico / Levantamento */}
            {proposal.scopeSummary ? (
              <div className="rounded-lg border border-primary/20 bg-accent/25 p-4 text-xs">
                <p className="font-bold uppercase tracking-wide text-navy">
                  Diagnóstico &amp; Escopo Proposto
                </p>
                <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-foreground">
                  {proposal.scopeSummary}
                </p>
              </div>
            ) : null}

            {oneTimeItems.length > 0 ? (
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-primary">
                  Produtos &amp; Serviços Avulsos
                </h2>
                <div className="divide-y rounded-lg border">
                  {oneTimeItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="space-y-0.5">
                        {item.sectionName ? (
                          <span className="inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                            {item.sectionName}
                          </span>
                        ) : null}
                        <p className="font-medium text-foreground">{item.description}</p>
                        {item.detailedDescription ? (
                          <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                            {item.detailedDescription}
                          </p>
                        ) : null}
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                          {item.discount > 0 ? ` · desc. -${formatCurrency(item.discount)}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums">
                        {formatCurrency(item.totalPrice)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {recurringItems.length > 0 ? (
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-primary">
                  Serviços Recorrentes (Mensalidade / Contrato)
                </h2>
                <div className="divide-y rounded-lg border">
                  {recurringItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-foreground">{item.description}</p>
                        {item.detailedDescription ? (
                          <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                            {item.detailedDescription}
                          </p>
                        ) : null}
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                          {item.billingCycle
                            ? ` · ${CRM_PROPOSAL_CYCLE_LABELS[item.billingCycle] ?? item.billingCycle}`
                            : ""}
                          {item.discount > 0 ? ` · desc. -${formatCurrency(item.discount)}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-semibold text-primary tabular-nums">
                        {formatCurrency(item.totalPrice)}/mês
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Totais */}
            <div className="space-y-2 rounded-lg bg-muted/40 p-4">
              {proposal.freightAmount > 0 ? (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Frete / Deslocamento</span>
                  <span className="font-mono">{formatCurrency(proposal.freightAmount)}</span>
                </div>
              ) : null}
              {proposal.discountAmount > 0 ? (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Desconto aplicado</span>
                  <span className="font-mono">-{formatCurrency(proposal.discountAmount)}</span>
                </div>
              ) : null}
              {proposal.totalOneTimeAmount > 0 ? (
                <div>
                  <div className="flex justify-between text-base font-bold text-foreground">
                    <span>Investimento Avulso</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(proposal.totalOneTimeAmount)}
                    </span>
                  </div>
                  {installments ? (
                    <p className="text-right text-xs text-muted-foreground">
                      {proposal.installmentsCount}x de {formatCurrency(installments[0] ?? 0)} no{" "}
                      {CRM_PROPOSAL_PAYMENT_LABELS[proposal.paymentMethod] ??
                        proposal.paymentMethod}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {proposal.totalMrrAmount > 0 ? (
                <div className="flex justify-between text-base font-bold text-primary">
                  <span>Investimento Mensal (Recorrente)</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(proposal.totalMrrAmount)}/mês
                  </span>
                </div>
              ) : null}
            </div>

            {/* Prazos, Garantia e Condições */}
            <div className="space-y-2.5 border-t pt-4 text-xs text-muted-foreground">
              {proposal.deliveryTerms || proposal.warrantyTerms ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {proposal.deliveryTerms ? (
                    <div className="flex items-start gap-2 rounded-md border bg-card p-2.5">
                      <TruckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                      <div>
                        <p className="font-semibold text-foreground">Prazo de entrega / execução</p>
                        <p>{proposal.deliveryTerms}</p>
                      </div>
                    </div>
                  ) : null}
                  {proposal.warrantyTerms ? (
                    <div className="flex items-start gap-2 rounded-md border bg-card p-2.5">
                      <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                      <div>
                        <p className="font-semibold text-foreground">Garantia</p>
                        <p>{proposal.warrantyTerms}</p>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <p>
                <strong className="text-foreground">Condição de pagamento:</strong>{" "}
                {CRM_PROPOSAL_PAYMENT_LABELS[proposal.paymentMethod] ?? proposal.paymentMethod} (
                {proposal.installmentsCount}x)
              </p>
              {proposal.paymentTerms ? (
                <p className="whitespace-pre-wrap">{proposal.paymentTerms}</p>
              ) : null}
              {proposal.notes ? (
                <p className="whitespace-pre-wrap border-t pt-2">{proposal.notes}</p>
              ) : null}
            </div>

            {/* Bloco do Consultor */}
            {seller?.name || seller?.email ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/25 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <UserCheckIcon className="size-4 text-primary" />
                  <span>
                    Consultor responsável:{" "}
                    <strong className="text-foreground">{seller.name || company.name}</strong>
                    {seller.email ? ` · ${seller.email}` : ""}
                  </span>
                </div>
                {company.phone ? <span className="text-muted-foreground">{company.phone}</span> : null}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Aceite digital ou solicitação de ajuste */}
        {canRespond ? (
          <Card className="border-primary/30">
            <CardHeader className="pb-2">
              <CardTitle className="text-base text-navy">
                {rejectMode ? "Solicitar ajuste na proposta" : "Aprovar proposta digitalmente"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!rejectMode ? (
                <form onSubmit={handleAccept} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="acceptName" className="text-xs">
                        Seu nome completo *
                      </Label>
                      <Input
                        id="acceptName"
                        value={acceptedByName}
                        onChange={(e) => setAcceptedByName(e.target.value)}
                        placeholder="Nome de quem aprova"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="acceptDoc" className="text-xs">
                        CPF ou CNPJ (opcional — agiliza o cadastro)
                      </Label>
                      <Input
                        id="acceptDoc"
                        value={acceptedByDocument}
                        onChange={(e) => setAcceptedByDocument(e.target.value)}
                        placeholder="00.000.000/0001-00"
                      />
                    </div>
                  </div>
                  {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs text-muted-foreground"
                      onClick={() => setRejectMode(true)}
                    >
                      <MessageSquareWarningIcon className="mr-1.5 size-3.5" />
                      Preciso de um ajuste
                    </Button>
                    <Button
                      type="submit"
                      disabled={loading}
                      className="gap-1.5 bg-success text-primary-foreground hover:bg-success/90"
                    >
                      <CheckCircle2Icon className="size-4" />
                      {loading ? "Confirmando..." : "Aprovar esta proposta"}
                    </Button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleReject} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="rejectReason" className="text-xs">
                      O que gostaria de ajustar? *
                    </Label>
                    <textarea
                      id="rejectReason"
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Ex.: Precisamos de 3 parcelas ou incluir mais 1 unidade..."
                      required
                      className="w-full rounded-md border bg-background px-3 py-2 text-xs"
                    />
                  </div>
                  {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setRejectMode(false)}
                    >
                      Voltar
                    </Button>
                    <Button type="submit" size="sm" disabled={loading}>
                      {loading ? "Enviando..." : "Enviar solicitação"}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        ) : null}

        <p className="text-center text-[11px] text-muted-foreground">
          Documento gerado via Fácila ERP · Registro eletrônico com data, hora e IP.
        </p>
      </div>
    </div>
  );
}
