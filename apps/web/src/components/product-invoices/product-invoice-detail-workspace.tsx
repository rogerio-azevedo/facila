"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  FilePenLine,
  FileText,
  RefreshCw,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";

import {
  cancelProductInvoiceAction,
  issueCorrectionLetterAction,
} from "@/actions/product-invoice-events";
import {
  discardRejectedProductInvoiceAction,
  emitReturnProductInvoiceAction,
  reconcileProductInvoiceAction,
  reemitRejectedProductInvoiceAction,
} from "@/actions/product-invoices";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format-currency";
import { formatNfeAccessKeyGroups } from "@/lib/nfe/access-key";
import {
  getFinNfeLabel,
  getProductInvoiceStatusMeta,
} from "@/lib/nfe/status-ui";
import type {
  NfeBillingDuplicate,
  NfeRecipientSnapshot,
  NfeTotalsSnapshot,
  NfeTransportSnapshot,
} from "@/server/db/schema";

type DetailProps = {
  invoice: {
    id: string;
    series: number;
    number: number;
    environment: "homologacao" | "producao";
    finNfe: number;
    natOp: string;
    status: string;
    accessKey: string | null;
    referencedAccessKey: string | null;
    authority: string | null;
    cStat: string | null;
    xMotivo: string | null;
    protocol: string | null;
    receiptNumber: string | null;
    salesOrderId: string | null;
    serviceOrderId: string | null;
    issuedAt: string;
    authorizedAt: string | null;
    canceledAt: string | null;
    hasXml: boolean;
    recipient: NfeRecipientSnapshot | null;
    totals: NfeTotalsSnapshot | null;
    transport: NfeTransportSnapshot | null;
    duplicates: NfeBillingDuplicate[];
    additionalInfo: string | null;
  };
  issuerName: string;
  issuerCnpj: string;
  salesOrder?: {
    id: string;
    orderNumber: number;
    status: string;
  } | null;
  items: Array<{
    id: string;
    lineNumber: number;
    sku: string;
    description: string;
    ncm: string;
    cfop: string;
    csosn: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    infAdProd: string | null;
  }>;
  events: Array<{
    id: string;
    eventType: string;
    tpEvento: string;
    seqNumber: number;
    status: string;
    textContent: string;
    cStat: string | null;
    xMotivo: string | null;
    protocol: string | null;
    createdAt: string;
  }>;
};

export function ProductInvoiceDetailWorkspace({
  invoice,
  issuerName,
  salesOrder,
  items,
  events,
}: DetailProps) {
  const router = useRouter();
  const statusMeta = getProductInvoiceStatusMeta(invoice.status);

  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [activePanel, setActivePanel] = useState<"none" | "cancel" | "cce">("none");
  const [cancelReason, setCancelReason] = useState("");
  const [cceText, setCceText] = useState("");
  const [copied, setCopied] = useState(false);

  const [isPending, startTransition] = useTransition();

  function copyKey() {
    if (!invoice.accessKey) return;
    void navigator.clipboard.writeText(invoice.accessKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleReconcile() {
    setFeedback(null);
    startTransition(async () => {
      const res = await reconcileProductInvoiceAction(invoice.id);
      setFeedback(
        res.ok
          ? { kind: "ok", text: res.message }
          : { kind: "error", text: res.error },
      );
      router.refresh();
    });
  }

  function handleReemit() {
    setFeedback(null);
    startTransition(async () => {
      const res = await reemitRejectedProductInvoiceAction(invoice.id);
      setFeedback(
        res.ok
          ? { kind: res.status === "authorized" ? "ok" : "error", text: res.message }
          : { kind: "error", text: res.error },
      );
      router.refresh();
    });
  }

  function handleDiscard() {
    setFeedback(null);
    startTransition(async () => {
      const res = await discardRejectedProductInvoiceAction(invoice.id);
      setFeedback(
        res.ok
          ? { kind: "ok", text: res.message }
          : { kind: "error", text: res.error },
      );
      router.refresh();
    });
  }

  function handleCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelProductInvoiceAction({
        productInvoiceId: invoice.id,
        justification: cancelReason,
      });
      if (res.ok) {
        setActivePanel("none");
        setCancelReason("");
        setFeedback({ kind: "ok", text: res.message });
      } else {
        setFeedback({ kind: "error", text: res.error });
      }
      router.refresh();
    });
  }

  function handleCceSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await issueCorrectionLetterAction({
        productInvoiceId: invoice.id,
        correctionText: cceText,
      });
      if (res.ok) {
        setActivePanel("none");
        setCceText("");
        setFeedback({ kind: "ok", text: res.message });
      } else {
        setFeedback({ kind: "error", text: res.error });
      }
      router.refresh();
    });
  }

  function handleEmitReturn() {
    setFeedback(null);
    startTransition(async () => {
      const res = await emitReturnProductInvoiceAction({
        originalInvoiceId: invoice.id,
        natOp: "Devolução de mercadoria",
      });
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error });
        return;
      }
      router.push(`/product-invoices/${res.invoiceId}`);
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={`NF-e nº ${String(invoice.number).padStart(6, "0")} · Série ${invoice.series}`}
        description={`${issuerName} · ${invoice.natOp} · ${getFinNfeLabel(invoice.finNfe)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {invoice.accessKey ? (
              <Button variant="outline" asChild>
                <a
                  href={`/api/product-invoices/${invoice.id}/file?kind=danfe`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText className="mr-1.5 h-4 w-4" />
                  DANFE (PDF)
                </a>
              </Button>
            ) : null}
            {invoice.hasXml ? (
              <Button variant="outline" asChild>
                <a href={`/api/product-invoices/${invoice.id}/file?kind=xml`}>
                  <Download className="mr-1.5 h-4 w-4" />
                  XML NF-e
                </a>
              </Button>
            ) : null}
            <Button variant="outline" asChild>
              <Link href="/product-invoices">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Voltar
              </Link>
            </Button>
          </div>
        }
      />

      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === "ok"
              ? "border-success/30 bg-success-soft text-success-foreground"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.kind === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* Status & Protocol Card */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
            >
              {statusMeta.label}
            </span>
            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                invoice.environment === "producao"
                  ? "bg-navy/10 text-navy"
                  : "bg-warning-soft text-warning-foreground"
              }`}
            >
              {invoice.environment === "producao" ? "Produção" : "Homologação"}
            </span>
            {invoice.authority ? (
              <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                SEFAZ {invoice.authority}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["processing", "reconciliation_required", "retry_pending", "manual_review"].includes(
              invoice.status,
            ) ? (
              <Button
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={handleReconcile}
              >
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                Consultar na SEFAZ
              </Button>
            ) : null}

            {invoice.status === "rejected" ? (
              <>
                {salesOrder &&
                salesOrder.status !== "invoiced" &&
                salesOrder.status !== "canceled" ? (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/sales?edit=${salesOrder.id}`}>
                      <FilePenLine className="mr-1.5 h-3.5 w-3.5" />
                      Editar Pedido #{salesOrder.orderNumber}
                    </Link>
                  </Button>
                ) : null}
                <Button size="sm" disabled={isPending} onClick={handleReemit}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reenviar Corrigida (mesmo nº {invoice.number})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={handleDiscard}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Descartar Número
                </Button>
              </>
            ) : null}

            {invoice.status === "authorized" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    setActivePanel((p) => (p === "cce" ? "none" : "cce"))
                  }
                >
                  <FilePenLine className="mr-1.5 h-3.5 w-3.5" />
                  Carta de Correção (CC-e)
                </Button>
                {invoice.finNfe === 1 ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={handleEmitReturn}
                  >
                    <Undo2 className="mr-1.5 h-3.5 w-3.5" />
                    Emitir Devolução (finNFe=4)
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={isPending}
                  onClick={() =>
                    setActivePanel((p) => (p === "cancel" ? "none" : "cancel"))
                  }
                >
                  <Ban className="mr-1.5 h-3.5 w-3.5" />
                  Cancelar NF-e
                </Button>
              </>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg bg-muted/40 p-3">
            <p className="text-[11px] font-semibold uppercase text-muted-foreground">
              Chave de Acesso (44 dígitos)
            </p>
            <div className="mt-1 flex items-center gap-2">
              <code className="text-xs font-semibold text-foreground break-all">
                {invoice.accessKey
                  ? formatNfeAccessKeyGroups(invoice.accessKey)
                  : "Não gerada"}
              </code>
              {invoice.accessKey ? (
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={copyKey}>
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              ) : null}
              {copied ? <span className="text-xs text-primary">Copiada!</span> : null}
            </div>
          </div>

          <div className="rounded-lg bg-muted/40 p-3">
            <p className="text-[11px] font-semibold uppercase text-muted-foreground">
              Retorno SEFAZ / Protocolo
            </p>
            <p className="mt-1 text-xs font-medium text-foreground">
              {invoice.protocol ? `Protocolo ${invoice.protocol} · ` : ""}
              {invoice.cStat ? `[${invoice.cStat}] ` : ""}
              {invoice.xMotivo || "Sem retorno registrado"}
            </p>
            {salesOrder ? (
              <p className="mt-1 text-xs">
                Pedido:{" "}
                <Link
                  href={
                    salesOrder.status !== "invoiced" && salesOrder.status !== "canceled"
                      ? `/sales?edit=${salesOrder.id}`
                      : `/sales?q=${salesOrder.orderNumber}`
                  }
                  className="font-medium text-primary underline"
                >
                  Pedido #{salesOrder.orderNumber}
                </Link>
              </p>
            ) : null}
            {invoice.serviceOrderId ? (
              <p className="mt-1 text-xs">
                Origem:{" "}
                <Link
                  href={`/service-orders/${invoice.serviceOrderId}`}
                  className="font-medium text-primary underline"
                >
                  Abrir Ordem de Serviço
                </Link>
              </p>
            ) : null}
          </div>
        </div>

        {/* Cancel Panel */}
        {activePanel === "cancel" ? (
          <form
            onSubmit={handleCancelSubmit}
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 space-y-3"
          >
            <Label htmlFor="cancel-reason" className="text-sm font-semibold text-destructive">
              Cancelar NF-e na SEFAZ (Evento 110111 · prazo legal 24h)
            </Label>
            <textarea
              id="cancel-reason"
              rows={3}
              required
              minLength={15}
              maxLength={255}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Informe o motivo do cancelamento (mínimo 15 caracteres)..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActivePanel("none")}
              >
                Fechar
              </Button>
              <Button type="submit" variant="destructive" size="sm" disabled={isPending}>
                {isPending ? "Cancelando..." : "Confirmar Cancelamento na SEFAZ"}
              </Button>
            </div>
          </form>
        ) : null}

        {/* CC-e Panel */}
        {activePanel === "cce" ? (
          <form
            onSubmit={handleCceSubmit}
            className="rounded-lg border border-primary/30 bg-sky/20 p-4 space-y-3"
          >
            <Label htmlFor="cce-text" className="text-sm font-semibold text-foreground">
              Carta de Correção Eletrônica — CC-e (Evento 110110)
            </Label>
            <p className="text-xs text-muted-foreground">
              Permite corrigir dados que não alterem valores, impostos, destinatário ou data de
              emissão.
            </p>
            <textarea
              id="cce-text"
              rows={3}
              required
              minLength={15}
              maxLength={1000}
              value={cceText}
              onChange={(e) => setCceText(e.target.value)}
              placeholder="Descreva a correção (mínimo 15 caracteres)..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActivePanel("none")}
              >
                Fechar
              </Button>
              <Button type="submit" size="sm" disabled={isPending}>
                {isPending ? "Registrando CC-e..." : "Enviar Carta de Correção"}
              </Button>
            </div>
          </form>
        ) : null}
      </section>

      {/* Recipient & Totals */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Destinatário</h3>
          {invoice.recipient ? (
            <div className="space-y-1 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">{invoice.recipient.name}</p>
              <p>Documento: {invoice.recipient.document}</p>
              <p>
                {invoice.recipient.street}, {invoice.recipient.number} ·{" "}
                {invoice.recipient.neighborhood}
              </p>
              <p>
                {invoice.recipient.city}/{invoice.recipient.uf} · CEP{" "}
                {invoice.recipient.postalCode}
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">—</p>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5 space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Totais da NF-e</h3>
          {invoice.totals ? (
            <div className="grid grid-cols-2 gap-2 text-sm">
              <span className="text-muted-foreground">Produtos:</span>
              <span className="text-right font-medium">
                {formatCurrency(invoice.totals.vProd)}
              </span>
              <span className="text-muted-foreground">Frete / Seguro / Outros:</span>
              <span className="text-right font-medium">
                {formatCurrency(
                  invoice.totals.vFrete + invoice.totals.vSeg + invoice.totals.vOutro,
                )}
              </span>
              <span className="text-muted-foreground">Desconto:</span>
              <span className="text-right font-medium">
                - {formatCurrency(invoice.totals.vDesc)}
              </span>
              <span className="font-semibold text-foreground">Total da Nota (vNF):</span>
              <span className="text-right text-base font-bold text-navy">
                {formatCurrency(invoice.totals.vNF)}
              </span>
            </div>
          ) : null}
        </section>
      </div>

      {/* Items */}
      <section className="overflow-x-auto rounded-xl border border-border bg-card">
        <div className="border-b border-border px-5 py-3">
          <h3 className="text-sm font-semibold text-foreground">
            Itens da Nota ({items.length})
          </h3>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5">#</th>
              <th className="px-4 py-2.5">Produto / N/S</th>
              <th className="px-4 py-2.5">NCM</th>
              <th className="px-4 py-2.5">CFOP</th>
              <th className="px-4 py-2.5">CSOSN</th>
              <th className="px-4 py-2.5 text-right">Qtd</th>
              <th className="px-4 py-2.5 text-right">Unitário</th>
              <th className="px-4 py-2.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2.5 text-muted-foreground">{item.lineNumber}</td>
                <td className="px-4 py-2.5">
                  <div className="font-medium text-foreground">
                    {item.description}{" "}
                    <span className="text-xs text-muted-foreground">({item.sku})</span>
                  </div>
                  {item.infAdProd ? (
                    <div className="text-xs text-primary">{item.infAdProd}</div>
                  ) : null}
                </td>
                <td className="px-4 py-2.5 font-mono text-xs">{item.ncm}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{item.cfop}</td>
                <td className="px-4 py-2.5 font-mono text-xs">{item.csosn}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {item.quantity} {item.unit}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {formatCurrency(item.unitPrice)}
                </td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                  {formatCurrency(item.totalPrice)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Events History */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-3">
        <h3 className="text-sm font-semibold text-foreground">
          Eventos SEFAZ (Cancelamento &amp; Cartas de Correção)
        </h3>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum evento registrado para esta NF-e.
          </p>
        ) : (
          <div className="space-y-2">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 text-sm"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {ev.eventType === "cancellation"
                        ? "Cancelamento (110111)"
                        : `Carta de Correção #${ev.seqNumber} (110110)`}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        ev.status === "authorized"
                          ? "bg-success-soft text-success-foreground"
                          : "bg-destructive/15 text-destructive"
                      }`}
                    >
                      {ev.status === "authorized" ? "Homologado" : ev.status}
                    </span>
                  </div>
                  <p className="text-xs text-foreground">{ev.textContent}</p>
                  <p className="text-xs text-muted-foreground">
                    {ev.protocol ? `Protocolo ${ev.protocol} · ` : ""}
                    {ev.cStat ? `[${ev.cStat}] ` : ""}
                    {ev.xMotivo}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">
                  {new Date(ev.createdAt).toLocaleString("pt-BR")}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
