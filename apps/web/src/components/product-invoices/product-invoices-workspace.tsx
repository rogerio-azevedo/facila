"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Hash,
  Plus,
  Search,
  Send,
  Settings,
  X,
} from "lucide-react";

import { emitProductInvoiceFromSalesOrderAction } from "@/actions/product-invoices";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCurrency } from "@/lib/format-currency";
import {
  getFinNfeLabel,
  getProductInvoiceStatusMeta,
} from "@/lib/nfe/status-ui";

type InvoiceRow = {
  id: string;
  series: number;
  number: number;
  environment: "homologacao" | "producao";
  finNfe: number;
  natOp: string;
  status: string;
  accessKey: string | null;
  protocol: string | null;
  cStat: string | null;
  xMotivo: string | null;
  issuerName: string;
  clientName: string;
  totalAmount: number;
  issuedAt: string;
  hasXml: boolean;
};

type EnabledIssuerOption = {
  id: string;
  name: string;
  environment: "homologacao" | "producao";
  series: number;
};

type EligibleSalesOrder = {
  id: string;
  orderNumber: number;
  clientName: string;
  operationType: string;
  natOp: string;
  totalAmount: number;
  issuerId: string | null;
};

type ProductInvoicesWorkspaceProps = {
  invoices: InvoiceRow[];
  total: number;
  query: { q: string; status: string; environment: "all" | "homologacao" | "producao" };
  enabledIssuers: EnabledIssuerOption[];
  eligibleSalesOrders: EligibleSalesOrder[];
};

export function ProductInvoicesWorkspace({
  invoices,
  total,
  query,
  enabledIssuers,
  eligibleSalesOrders,
}: ProductInvoicesWorkspaceProps) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);
  const [statusFilter, setStatusFilter] = useState(query.status);
  const [envFilter, setEnvFilter] = useState(query.environment);

  const [emitOpen, setEmitOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(
    eligibleSalesOrders[0]?.id ?? "",
  );
  const [selectedIssuerId, setSelectedIssuerId] = useState(
    enabledIssuers[0]?.id ?? "",
  );
  const [indPres, setIndPres] = useState("1");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [isEmitting, startEmit] = useTransition();

  const authorizedCount = invoices.filter((i) => i.status === "authorized").length;
  const authorizedTotal = invoices
    .filter((i) => i.status === "authorized")
    .reduce((acc, i) => acc + i.totalAmount, 0);
  const attentionCount = invoices.filter((i) =>
    ["rejected", "reconciliation_required", "manual_review", "processing"].includes(
      i.status,
    ),
  ).length;

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (envFilter !== "all") params.set("environment", envFilter);
    router.push(`/product-invoices${params.toString() ? `?${params.toString()}` : ""}`);
  }

  function handleEmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startEmit(async () => {
      const res = await emitProductInvoiceFromSalesOrderAction({
        salesOrderId: selectedOrderId,
        issuerId: selectedIssuerId,
        finNfe: 1,
        indPres: Number(indPres),
        additionalInfo: additionalInfo || null,
      });

      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error });
        return;
      }

      setFeedback({
        kind: res.status === "authorized" ? "ok" : "error",
        text: res.message,
      });
      setEmitOpen(false);
      router.push(`/product-invoices/${res.invoiceId}`);
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notas de Produto (NF-e · Modelo 55)"
        description="Emissão direta na SEFAZ via certificado digital A1, sem custo por nota fiscal."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link href="/product-invoices/number-gaps">
                <Hash className="mr-1.5 h-4 w-4" />
                Salto / Inutilizar
              </Link>
            </Button>
            <Button
              onClick={() => {
                setFeedback(null);
                setEmitOpen((v) => !v);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Emitir NF-e
            </Button>
          </div>
        }
      />

      {enabledIssuers.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning-foreground">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Nenhum emissor habilitado para NF-e (Modelo 55)</p>
              <p className="text-xs opacity-90">
                Abra um emissor, informe a Inscrição Estadual (IE) e ative a seção{" "}
                <strong>NF-e de Mercadorias</strong> para começar em Homologação ou Produção.
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" asChild>
            <Link href="/issuers">
              <Settings className="mr-1.5 h-3.5 w-3.5" />
              Configurar Emissores
            </Link>
          </Button>
        </div>
      ) : null}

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

      {emitOpen ? (
        <form
          onSubmit={handleEmit}
          className="rounded-xl border border-primary/30 bg-card p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileCode2 className="h-5 w-5 text-primary" />
              <h2 className="text-base font-semibold text-foreground">
                Emitir NF-e (Modelo 55) a partir de Pedido Confirmado
              </h2>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setEmitOpen(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {eligibleSalesOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Não há pedidos de venda confirmados aguardando NF-e. Crie ou confirme um pedido em{" "}
              <Link href="/sales" className="font-medium text-primary underline">
                Pedidos de Venda
              </Link>{" "}
              ou feche uma Ordem de Serviço com peças.
            </p>
          ) : (
            <>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="emit-order">Pedido de Venda / Remessa</Label>
                  <select
                    id="emit-order"
                    value={selectedOrderId}
                    onChange={(e) => setSelectedOrderId(e.target.value)}
                    required
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {eligibleSalesOrders.map((o) => (
                      <option key={o.id} value={o.id}>
                        #{o.orderNumber} · {o.clientName} · {o.natOp} (
                        {formatCurrency(o.totalAmount)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="emit-issuer">Emissor NF-e</Label>
                  <select
                    id="emit-issuer"
                    value={selectedIssuerId}
                    onChange={(e) => setSelectedIssuerId(e.target.value)}
                    required
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    {enabledIssuers.map((iss) => (
                      <option key={iss.id} value={iss.id}>
                        {iss.name} · Série {iss.series} (
                        {iss.environment === "producao" ? "PRODUÇÃO" : "HOMOLOGAÇÃO"})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="emit-indpres">Indicador de Presença</Label>
                  <select
                    id="emit-indpres"
                    value={indPres}
                    onChange={(e) => setIndPres(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="1">1 — Operação presencial</option>
                    <option value="2">2 — Internet</option>
                    <option value="3">3 — Teleatendimento</option>
                    <option value="9">9 — Operação não presencial (outros)</option>
                    <option value="0">0 — Não se aplica (remessa/comodato)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="emit-adic">Informações Complementares (opcional)</Label>
                <Input
                  id="emit-adic"
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  placeholder="Ex.: Equipamentos instalados conforme contrato de monitoramento..."
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEmitOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isEmitting || !selectedOrderId || !selectedIssuerId}
                >
                  <Send className="mr-1.5 h-4 w-4" />
                  {isEmitting ? "Transmitindo para SEFAZ..." : "Assinar e Transmitir NF-e"}
                </Button>
              </div>
            </>
          )}
        </form>
      ) : null}

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            NF-e Autorizadas
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground">{authorizedCount}</p>
          <p className="text-xs text-muted-foreground">{total} nota(s) no filtro atual</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Volume Autorizado
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground">
            {formatCurrency(authorizedTotal)}
          </p>
          <p className="text-xs text-muted-foreground">Total de mercadorias/remessas</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Pendências / Rejeições
          </p>
          <p className="mt-1 text-2xl font-bold text-foreground">{attentionCount}</p>
          <p className="text-xs text-muted-foreground">
            Reconciliação automática a cada 10 min
          </p>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={applyFilters}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3"
      >
        <div className="relative flex-1 min-w-52">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por chave de acesso, protocolo ou natureza..."
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="all">Todos os status</option>
          <option value="authorized">Autorizada</option>
          <option value="processing">Processando</option>
          <option value="reconciliation_required">Aguardando consulta</option>
          <option value="rejected">Rejeitada</option>
          <option value="cancelled">Cancelada</option>
          <option value="discarded">Descartada</option>
        </select>
        <select
          value={envFilter}
          onChange={(e) =>
            setEnvFilter(e.target.value as "all" | "homologacao" | "producao")
          }
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="all">Todos ambientes</option>
          <option value="producao">Produção</option>
          <option value="homologacao">Homologação</option>
        </select>
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
      </form>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted/40 text-left text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Número / Série</th>
              <th className="px-4 py-3">Destinatário / Operação</th>
              <th className="px-4 py-3">Ambiente</th>
              <th className="px-4 py-3 text-right">Valor Total</th>
              <th className="px-4 py-3">Status SEFAZ</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {invoices.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  Nenhuma NF-e encontrada. Emita sua primeira nota a partir de um Pedido de Venda
                  confirmado ou de uma Ordem de Serviço com peças.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => {
                const statusMeta = getProductInvoiceStatusMeta(inv.status);
                return (
                  <tr key={inv.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <Link
                        href={`/product-invoices/${inv.id}`}
                        className="font-semibold text-primary hover:underline"
                      >
                        NF-e {String(inv.number).padStart(6, "0")}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        Série {inv.series} · {getFinNfeLabel(inv.finNfe)} ·{" "}
                        {new Date(inv.issuedAt).toLocaleDateString("pt-BR")}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{inv.clientName}</div>
                      <div className="text-xs text-muted-foreground">
                        {inv.natOp} · {inv.issuerName}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          inv.environment === "producao"
                            ? "bg-navy/10 text-navy"
                            : "bg-warning-soft text-warning-foreground"
                        }`}
                      >
                        {inv.environment === "producao" ? "Produção" : "Homologação"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {formatCurrency(inv.totalAmount)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {inv.cStat ? (
                        <div className="mt-0.5 max-w-56 truncate text-[11px] text-muted-foreground">
                          [{inv.cStat}] {inv.xMotivo}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {inv.accessKey ? (
                          <Button variant="outline" size="sm" asChild title="Baixar DANFE PDF">
                            <a
                              href={`/api/product-invoices/${inv.id}/file?kind=danfe`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        ) : null}
                        {inv.hasXml ? (
                          <Button variant="outline" size="sm" asChild title="Baixar XML NF-e">
                            <a href={`/api/product-invoices/${inv.id}/file?kind=xml`}>
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        ) : null}
                        <Button variant="outline" size="sm" asChild>
                          <Link href={`/product-invoices/${inv.id}`}>
                            <ExternalLink className="mr-1 h-3.5 w-3.5" />
                            Detalhes
                          </Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
