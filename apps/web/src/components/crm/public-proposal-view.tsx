"use client";

import { useState } from "react";
import {
  CheckCircle2Icon,
  ClockIcon,
  FileDownIcon,
  MessageSquareWarningIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format-currency";

type PublicProposalViewProps = {
  token: string;
  company: {
    name: string;
    legalName: string | null;
    email: string | null;
    phone: string | null;
  };
  customerName: string;
  proposal: {
    code: string;
    title: string;
    status: string;
    validUntil: string | null;
    totalOneTimeAmount: number;
    totalMrrAmount: number;
    discountAmount: number;
    paymentMethod: string;
    installmentsCount: number;
    paymentTerms: string | null;
    notes: string | null;
    acceptedAt: string | null;
    acceptedByName: string | null;
    rejectionReason: string | null;
  };
  items: Array<{
    id: string;
    billingKind: "one_time" | "recurring";
    description: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    billingCycle: string | null;
  }>;
  isExpired: boolean;
};

const PAYMENT_LABELS: Record<string, string> = {
  pix: "Pix",
  boleto: "Boleto Bancário",
  transfer: "Transferência",
  cash: "Dinheiro",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  other: "Outro",
};

export function PublicProposalView({
  token,
  company,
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
            <div>
              <p className="text-xs uppercase tracking-wider text-sky">Proposta Comercial</p>
              <h1 className="mt-1 text-xl font-bold">{company.name}</h1>
              <p className="mt-1 text-xs text-primary-foreground/75">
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
            {oneTimeItems.length > 0 ? (
              <div className="space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wide text-primary">
                  Itens Avulsos (Produtos / Serviços)
                </h2>
                <div className="divide-y rounded-lg border">
                  {oneTimeItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-foreground">{item.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-mono font-semibold tabular-nums">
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
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-medium text-foreground">{item.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-primary tabular-nums">
                        {formatCurrency(item.totalPrice)}/mês
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Totais */}
            <div className="rounded-lg bg-muted/40 p-4 space-y-2">
              {proposal.discountAmount > 0 ? (
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Desconto aplicado</span>
                  <span className="font-mono">-{formatCurrency(proposal.discountAmount)}</span>
                </div>
              ) : null}
              {proposal.totalOneTimeAmount > 0 ? (
                <div className="flex justify-between text-base font-bold text-foreground">
                  <span>Investimento Avulso</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(proposal.totalOneTimeAmount)}
                  </span>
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

            <div className="space-y-2 text-xs text-muted-foreground border-t pt-4">
              <p>
                <strong className="text-foreground">Condição de pagamento:</strong>{" "}
                {PAYMENT_LABELS[proposal.paymentMethod] ?? proposal.paymentMethod} (
                {proposal.installmentsCount}x)
              </p>
              {proposal.paymentTerms ? (
                <p className="whitespace-pre-wrap">{proposal.paymentTerms}</p>
              ) : null}
              {proposal.notes ? (
                <p className="whitespace-pre-wrap border-t pt-2">{proposal.notes}</p>
              ) : null}
            </div>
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
