"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import {
  CheckCircle2Icon,
  ClipboardListIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ReceiptIcon,
  ShoppingCartIcon,
} from "lucide-react";

import {
  createDirectServiceReceivablesFromCrmAction,
  createDraftSalesOrderFromCrmAction,
  createServiceOrderFromCrmAction,
} from "@/actions/crm-opportunity-links";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  computeInstallmentAmounts,
  computeProportionalOneTimeDiscount,
  CRM_PROPOSAL_PAYMENT_LABELS,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import type { ErpLinkedDocumentSummary } from "@/server/crm/erp-handoff-service";

export type ConvertProposalItemDto = {
  id: string;
  itemKind: "product" | "service" | "custom";
  billingKind: "one_time" | "recurring";
  productId: string | null;
  description: string;
  quantity: number;
  unit: string;
  totalPrice: number;
};

type ConvertProposalErpDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunity: {
    id: string;
    title: string;
  };
  clientId: string;
  proposal: {
    id: string;
    code: string;
    title: string;
    oneTimeSubtotal: number;
    freightAmount: number;
    discountAmount: number;
    mrrDiscountAmount: number;
    totalOneTimeAmount: number;
    totalMrrAmount: number;
    paymentMethod: string;
    installmentsCount: number;
    scopeSummary?: string | null;
  };
  items: ConvertProposalItemDto[];
  existingLinks: ErpLinkedDocumentSummary[];
  canCreateSalesOrder: boolean;
  canCreateServiceOrder: boolean;
  canCreateDirectReceivables: boolean;
  canCreateContract: boolean;
  onCompleted?: (summary: string) => void;
};

export function ConvertProposalErpDialog({
  open,
  onOpenChange,
  opportunity,
  clientId,
  proposal,
  items,
  existingLinks,
  canCreateSalesOrder,
  canCreateServiceOrder,
  canCreateDirectReceivables,
  canCreateContract,
  onCompleted,
}: ConvertProposalErpDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Array<{ label: string; href: string }>>([]);

  const productItems = useMemo(
    () => items.filter((i) => i.billingKind === "one_time" && i.itemKind === "product" && i.productId),
    [items],
  );
  const serviceOneTimeItems = useMemo(
    () => items.filter((i) => i.billingKind === "one_time" && i.itemKind !== "product"),
    [items],
  );
  const recurringItems = useMemo(
    () => items.filter((i) => i.billingKind === "recurring"),
    [items],
  );

  const alreadyHasSalesOrder = existingLinks.some(
    (l) => l.targetType === "sales_order" && l.proposalId === proposal.id,
  );
  const alreadyHasServiceOrder = existingLinks.some(
    (l) => l.targetType === "service_order" && l.proposalId === proposal.id,
  );
  const alreadyHasDirectAr = existingLinks.some(
    (l) => l.targetType === "account_receivable" && l.proposalId === proposal.id,
  );

  // Cálculo transparente de parcelas de produto vs serviço
  const oneTimeGlobalDiscount = Math.max(0, proposal.discountAmount - proposal.mrrDiscountAmount);
  const productSubtotal = productItems.reduce((acc, i) => acc + i.totalPrice, 0);
  const serviceSubtotal = serviceOneTimeItems.reduce((acc, i) => acc + i.totalPrice, 0);
  const productDiscount = computeProportionalOneTimeDiscount({
    subsetSubtotal: productSubtotal,
    totalOneTimeSubtotal: proposal.oneTimeSubtotal || productSubtotal,
    oneTimeGlobalDiscount,
  });
  const serviceDiscount = computeProportionalOneTimeDiscount({
    subsetSubtotal: serviceSubtotal,
    totalOneTimeSubtotal: proposal.oneTimeSubtotal || serviceSubtotal,
    oneTimeGlobalDiscount,
  });
  const netProductTotal = Math.max(0, productSubtotal - productDiscount + proposal.freightAmount);
  const netServiceTotal = Math.max(
    0,
    serviceSubtotal - serviceDiscount + (productItems.length === 0 ? proposal.freightAmount : 0),
  );

  // Escolhas do usuário
  const [generateSalesOrder, setGenerateSalesOrder] = useState(
    () => canCreateSalesOrder && productItems.length > 0 && !alreadyHasSalesOrder,
  );

  const [serviceHandling, setServiceHandling] = useState<"service_order" | "direct_ar" | "none">(
    () => {
      if (serviceOneTimeItems.length === 0 && productItems.length === 0) return "none";
      if (canCreateServiceOrder && !alreadyHasServiceOrder) return "service_order";
      if (canCreateDirectReceivables && serviceOneTimeItems.length > 0 && !alreadyHasDirectAr) {
        return "direct_ar";
      }
      return "none";
    },
  );

  const [osTitle, setOsTitle] = useState(`Instalação / Execução — ${opportunity.title}`);
  const [osPriority, setOsPriority] = useState<"low" | "normal" | "high" | "urgent">("normal");
  const [osOnlyServices, setOsOnlyServices] = useState(() => productItems.length > 0);

  const [arFirstDueDate, setArFirstDueDate] = useState(() => {
    const dt = new Date(Date.now() + 7 * 86_400_000);
    return dt.toISOString().slice(0, 10);
  });
  const [arInstallments, setArInstallments] = useState(proposal.installmentsCount || 1);
  const [arPaymentMethod, setArPaymentMethod] = useState(proposal.paymentMethod || "boleto");

  const arPreviewParts = useMemo(
    () => computeInstallmentAmounts(netServiceTotal, arInstallments),
    [netServiceTotal, arInstallments],
  );

  const contractHref = `/contracts/new?clientId=${clientId}&crmOpportunityId=${opportunity.id}&name=${encodeURIComponent(
    opportunity.title,
  )}${proposal.totalMrrAmount > 0 ? `&amount=${proposal.totalMrrAmount}` : ""}&returnTo=${encodeURIComponent(
    `/crm/proposals/${proposal.id}`,
  )}`;

  function handleExecuteConversion() {
    setError(null);
    setResults([]);

    if (!generateSalesOrder && serviceHandling === "none") {
      setError("Selecione ao menos um documento para gerar agora.");
      return;
    }

    startTransition(async () => {
      const created: Array<{ label: string; href: string }> = [];

      if (generateSalesOrder) {
        const soRes = await createDraftSalesOrderFromCrmAction({
          opportunityId: opportunity.id,
          proposalId: proposal.id,
        });
        if (!soRes.success) {
          setError(soRes.error);
          return;
        }
        created.push({
          label: `Pedido de Venda #${soRes.orderNumber} (Rascunho)`,
          href: "/sales",
        });
      }

      if (serviceHandling === "service_order") {
        const osRes = await createServiceOrderFromCrmAction({
          opportunityId: opportunity.id,
          proposalId: proposal.id,
          title: osTitle,
          priority: osPriority,
          itemScope: osOnlyServices && generateSalesOrder ? "services_only" : osOnlyServices ? "services_only" : "all_one_time",
        });
        if (!osRes.success) {
          setError(osRes.error);
          if (created.length > 0) setResults(created);
          return;
        }
        created.push({
          label: `Ordem de Serviço ${osRes.code}`,
          href: `/service-orders/${osRes.serviceOrderId}`,
        });
      } else if (serviceHandling === "direct_ar") {
        const arRes = await createDirectServiceReceivablesFromCrmAction({
          opportunityId: opportunity.id,
          proposalId: proposal.id,
          firstDueDate: arFirstDueDate,
          installmentsCount: arInstallments,
          paymentMethod: arPaymentMethod as
            | "pix"
            | "boleto"
            | "transfer"
            | "cash"
            | "credit_card"
            | "debit_card"
            | "other",
        });
        if (!arRes.success) {
          setError(arRes.error);
          if (created.length > 0) setResults(created);
          return;
        }
        created.push({
          label: `Faturamento Direto (${arRes.installmentsCount}x · ${formatCurrency(arRes.totalAmount)})`,
          href: `/accounts-receivable/${arRes.receivableIds[0] ?? ""}`,
        });
      }

      setResults(created);
      onCompleted?.(
        `Documentos gerados com sucesso: ${created.map((c) => c.label).join(" + ")}.`,
      );
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-navy">
            Converter Orçamento {proposal.code} no ERP
          </DialogTitle>
          <DialogDescription>
            Escolha o destino operacional e financeiro de cada bloco de itens sem redigitação e sem
            duplicação.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* BLOCO 1: PRODUTOS AVULSOS -> PEDIDO DE VENDA */}
          {productItems.length > 0 ? (
            <div className="space-y-2 rounded-lg border bg-card p-3.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <label className="flex items-start gap-2.5 font-semibold text-navy">
                  <input
                    type="checkbox"
                    checked={generateSalesOrder}
                    disabled={!canCreateSalesOrder || alreadyHasSalesOrder}
                    onChange={(e) => setGenerateSalesOrder(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="inline-flex items-center gap-1.5">
                      <ShoppingCartIcon className="size-3.5 text-primary" />
                      Produtos ({productItems.length} item/ns) → Pedido de Venda (Rascunho)
                    </span>
                    <span className="mt-0.5 block font-normal text-muted-foreground">
                      Total estimado: <strong>{formatCurrency(netProductTotal)}</strong>
                      {productDiscount > 0
                        ? ` (desconto proporcional: -${formatCurrency(productDiscount)})`
                        : ""}
                      {proposal.freightAmount > 0
                        ? ` · frete ${formatCurrency(proposal.freightAmount)}`
                        : ""}
                      . Pronto em <code>/sales</code> para baixar estoque e emitir NF-e.
                    </span>
                  </span>
                </label>
                {alreadyHasSalesOrder ? (
                  <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                    Já gerado
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* BLOCO 2: SERVIÇOS AVULSOS / EXECUÇÃO -> OS OU FATURAMENTO DIRETO */}
          {serviceOneTimeItems.length > 0 || productItems.length > 0 ? (
            <div className="space-y-3 rounded-lg border bg-card p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-navy">
                  Execução &amp; Faturamento de Serviços Avulsos
                  {serviceOneTimeItems.length > 0
                    ? ` (${serviceOneTimeItems.length} item/ns · ${formatCurrency(netServiceTotal)})`
                    : " (instalação / suporte opcional)"}
                </p>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={!canCreateServiceOrder || alreadyHasServiceOrder}
                  onClick={() => setServiceHandling("service_order")}
                  className={`rounded-md border p-2.5 text-left transition ${
                    serviceHandling === "service_order"
                      ? "border-primary bg-accent/40 ring-1 ring-primary"
                      : "bg-background hover:border-primary/40 disabled:opacity-50"
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-semibold text-navy">
                    <ClipboardListIcon className="size-3.5 text-primary" />
                    Abrir OS (Executar → Faturar)
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {alreadyHasServiceOrder
                      ? "OS já gerada para esta proposta."
                      : "Envia para a fila técnica e fatura após concluir."}
                  </p>
                </button>

                <button
                  type="button"
                  disabled={
                    !canCreateDirectReceivables ||
                    serviceOneTimeItems.length === 0 ||
                    alreadyHasDirectAr
                  }
                  onClick={() => setServiceHandling("direct_ar")}
                  className={`rounded-md border p-2.5 text-left transition ${
                    serviceHandling === "direct_ar"
                      ? "border-primary bg-accent/40 ring-1 ring-primary"
                      : "bg-background hover:border-primary/40 disabled:opacity-50"
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-semibold text-navy">
                    <ReceiptIcon className="size-3.5 text-primary" />
                    Faturar Direto (Receber Antes)
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {alreadyHasDirectAr
                      ? "Recebíveis já gerados."
                      : !canCreateDirectReceivables
                        ? "Disponível para Backoffice / Financeiro."
                        : serviceOneTimeItems.length === 0
                          ? "Sem itens de serviço avulso."
                          : "Gera Contas a Receber pronto p/ NFS-e e boleto/Pix."}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setServiceHandling("none")}
                  className={`rounded-md border p-2.5 text-left transition ${
                    serviceHandling === "none"
                      ? "border-primary bg-accent/40 ring-1 ring-primary"
                      : "bg-background hover:border-primary/40"
                  }`}
                >
                  <p className="font-semibold text-foreground">Não gerar agora</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Você poderá abrir OS ou faturar depois.
                  </p>
                </button>
              </div>

              {serviceHandling === "service_order" ? (
                <div className="space-y-2.5 rounded-md border bg-muted/20 p-3">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[11px]">Título da OS</Label>
                      <Input
                        value={osTitle}
                        onChange={(e) => setOsTitle(e.target.value)}
                        className="h-8 bg-card text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Prioridade</Label>
                      <Select
                        value={osPriority}
                        onValueChange={(v) =>
                          setOsPriority(v as "low" | "normal" | "high" | "urgent")
                        }
                      >
                        <SelectTrigger className="h-8 bg-card text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Baixa</SelectItem>
                          <SelectItem value="normal">Normal</SelectItem>
                          <SelectItem value="high">Alta</SelectItem>
                          <SelectItem value="urgent">Urgente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {productItems.length > 0 ? (
                    <label className="flex items-center gap-2 text-[11px] text-foreground">
                      <input
                        type="checkbox"
                        checked={osOnlyServices}
                        onChange={(e) => setOsOnlyServices(e.target.checked)}
                      />
                      Copiar <strong>apenas serviços</strong> para a OS (evita duplicar os produtos
                      que já vão para o Pedido de Venda / NF-e)
                    </label>
                  ) : null}
                </div>
              ) : null}

              {serviceHandling === "direct_ar" ? (
                <div className="space-y-2.5 rounded-md border bg-muted/20 p-3">
                  <div className="grid gap-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label className="text-[11px]">1º Vencimento *</Label>
                      <Input
                        type="date"
                        value={arFirstDueDate}
                        onChange={(e) => setArFirstDueDate(e.target.value)}
                        className="h-8 bg-card text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Parcelas</Label>
                      <Input
                        type="number"
                        min={1}
                        max={36}
                        value={arInstallments}
                        onChange={(e) =>
                          setArInstallments(Math.max(1, Math.min(36, Number(e.target.value) || 1)))
                        }
                        className="h-8 bg-card text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px]">Pagamento</Label>
                      <Select value={arPaymentMethod} onValueChange={setArPaymentMethod}>
                        <SelectTrigger className="h-8 bg-card text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(CRM_PROPOSAL_PAYMENT_LABELS).map(([k, lbl]) => (
                            <SelectItem key={k} value={k}>
                              {lbl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Serão criados <strong>{arPreviewParts.length}</strong> título(s) a receber no
                    total de <strong>{formatCurrency(netServiceTotal)}</strong>
                    {arPreviewParts.length > 1
                      ? ` (${arPreviewParts.length}x de ~${formatCurrency(arPreviewParts[0] ?? 0)})`
                      : ""}
                    .
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* BLOCO 3: RECORRENTE -> CONTRATO */}
          {recurringItems.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-accent/25 p-3.5 text-xs">
              <div>
                <p className="flex items-center gap-1.5 font-semibold text-navy">
                  <FileTextIcon className="size-3.5 text-primary" />
                  Serviços Recorrentes ({recurringItems.length} item/ns ·{" "}
                  {formatCurrency(proposal.totalMrrAmount)}/mês)
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Contratos mensais passam por revisão de vencimento, reajuste e plano de faturamento.
                </p>
              </div>
              {canCreateContract ? (
                <Button size="sm" variant="outline" className="h-7 bg-card text-xs" asChild>
                  <Link href={contractHref}>
                    Criar Contrato Recorrente
                    <ExternalLinkIcon className="ml-1 size-3" />
                  </Link>
                </Button>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  Solicite ao Backoffice a ativação do contrato.
                </span>
              )}
            </div>
          ) : null}

          {error ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}

          {results.length > 0 ? (
            <div className="space-y-2 rounded-lg border border-success/40 bg-success-soft/40 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-success">
                <CheckCircle2Icon className="size-4" />
                Documentos gerados no ERP!
              </p>
              <div className="flex flex-wrap gap-2">
                {results.map((r) => (
                  <Button key={r.label} size="sm" variant="outline" className="h-7 bg-card text-xs" asChild>
                    <Link href={r.href}>
                      {r.label}
                      <ExternalLinkIcon className="ml-1 size-3" />
                    </Link>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Fechar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isPending || (!generateSalesOrder && serviceHandling === "none")}
              onClick={handleExecuteConversion}
            >
              {isPending ? "Convertendo..." : "Gerar Documentos Selecionados"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
