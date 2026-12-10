"use client";

import type { SalesOrderOperationType, SalesOrderStatus } from "@facila/shared";
import {
  CheckCircle2Icon,
  FileCode2Icon,
  FileTextIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  ShoppingCartIcon,
  Trash2Icon,
  XCircleIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { emitProductInvoiceFromSalesOrderAction } from "@/actions/product-invoices";

import {
  cancelSalesOrderAction,
  confirmSalesOrderAction,
  createSalesOrderAction,
  updateSalesOrderAction,
} from "@/actions/sales-orders";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { getProductInvoiceStatusMeta } from "@/lib/nfe/status-ui";
import {
  salesOrderFreightModeLabels,
  salesOrderOperationTypeLabels,
  salesOrderPaymentMethodLabels,
  salesOrderStatusLabels,
  type SalesOrderListQuery,
} from "@/schemas/sales-orders";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { ProductInvoiceStatusSummary } from "@/server/dal/product-invoices";
import type { ProductOption } from "@/server/dal/products";
import type { SalesOrderRecord } from "@/server/dal/sales-orders";

type SalesWorkspaceProps = {
  orders: SalesOrderRecord[];
  total: number;
  query: SalesOrderListQuery;
  initialEditOrderId?: string | null;
  invoiceSummaryById?: Record<string, ProductInvoiceStatusSummary>;
  clients: Array<{ id: string; name: string }>;
  products: ProductOption[];
  locations: Array<{ id: string; name: string; isDefault: boolean }>;
  issuers: Array<{ id: string; name: string }>;
  enabledNfeIssuerIds: string[];
  bankAccounts: Array<{ id: string; name: string }>;
  incomeCategories: FinancialCategoryOption[];
};

type EditOrderFormState = {
  issuerId: string;
  natOp: string;
  paymentMethod: string;
  installmentsCount: string;
  firstDueDate: string;
  freightMode: string;
  carrierName: string;
  carrierDocument: string;
  volumesCount: string;
  additionalInfo: string;
  notes: string;
};

function buildEditFormFromOrder(order: SalesOrderRecord): EditOrderFormState {
  return {
    issuerId: order.issuerId ?? "",
    natOp: order.natOp ?? "",
    paymentMethod: order.paymentMethod || "boleto",
    installmentsCount: String(order.installmentsCount || 1),
    firstDueDate: order.firstDueDate
      ? new Date(order.firstDueDate).toISOString().slice(0, 10)
      : "",
    freightMode: order.freightMode || "9",
    carrierName: order.carrierName ?? "",
    carrierDocument: order.carrierDocument ?? "",
    volumesCount: order.volumesCount !== null ? String(order.volumesCount) : "",
    additionalInfo: order.additionalInfo ?? "",
    notes: order.notes ?? "",
  };
}

type DraftLineItem = {
  productId: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  serialNumbers: string;
};

export function SalesWorkspace({
  orders,
  total,
  query,
  initialEditOrderId,
  invoiceSummaryById = {},
  clients,
  products,
  locations,
  issuers,
  enabledNfeIssuerIds,
  bankAccounts,
  incomeCategories,
}: SalesWorkspaceProps) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(query.q);
  const [statusFilter, setStatusFilter] = useState<string>(query.status);
  const [opFilter, setOpFilter] = useState<string>(query.operationType);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const defaultLocationId =
    locations.find((l) => l.isDefault)?.id ?? locations[0]?.id ?? "";

  const [dialogOpen, setDialogOpen] = useState(false);
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [operationType, setOperationType] = useState<SalesOrderOperationType>("sale");
  const [stockLocationId, setStockLocationId] = useState(defaultLocationId);
  const [issuerId, setIssuerId] = useState(issuers[0]?.id ?? "");
  const [bankAccountId, setBankAccountId] = useState(bankAccounts[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("boleto");
  const [installmentsCount, setInstallmentsCount] = useState("1");
  const [firstDueDate, setFirstDueDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [freightAmount, setFreightAmount] = useState("0");
  const [discountAmount, setDiscountAmount] = useState("0");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<DraftLineItem[]>([
    {
      productId: products[0]?.id ?? "",
      quantity: "1",
      unitPrice: products[0] ? String(Number(products[0].unitPrice)) : "0",
      discount: "0",
      serialNumbers: "",
    },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const initialEditOrder = useMemo(() => {
    if (!initialEditOrderId) return null;
    const found = orders.find((o) => o.id === initialEditOrderId);
    if (!found || found.status === "invoiced" || found.status === "canceled") return null;
    return found;
  }, [initialEditOrderId, orders]);

  const [editingOrder, setEditingOrder] = useState<SalesOrderRecord | null>(
    () => initialEditOrder,
  );
  const [editValues, setEditValues] = useState<EditOrderFormState>(() =>
    initialEditOrder
      ? buildEditFormFromOrder(initialEditOrder)
      : {
          issuerId: "",
          natOp: "",
          paymentMethod: "boleto",
          installmentsCount: "1",
          firstDueDate: "",
          freightMode: "9",
          carrierName: "",
          carrierDocument: "",
          volumesCount: "",
          additionalInfo: "",
          notes: "",
        },
  );
  const [editError, setEditError] = useState<string | null>(null);

  function openEditOrder(order: SalesOrderRecord) {
    setEditingOrder(order);
    setEditValues(buildEditFormFromOrder(order));
    setEditError(null);
  }

  function submitEditOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!editingOrder) return;
    setEditError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await updateSalesOrderAction(editingOrder.id, {
        issuerId: editValues.issuerId || null,
        natOp: editValues.natOp.trim() || undefined,
        paymentMethod: editValues.paymentMethod,
        installmentsCount: Number(editValues.installmentsCount || 1),
        firstDueDate: editValues.firstDueDate || null,
        freightMode: editValues.freightMode,
        carrierName: editValues.carrierName || null,
        carrierDocument: editValues.carrierDocument || null,
        volumesCount: editValues.volumesCount === "" ? null : Number(editValues.volumesCount),
        additionalInfo: editValues.additionalInfo || null,
        notes: editValues.notes || null,
      });

      if (res.error) {
        setEditError(res.error);
        return;
      }

      const orderNumber = editingOrder.orderNumber;
      const invoiceId = editingOrder.activeProductInvoiceId;
      setEditingOrder(null);
      setFeedback({
        kind: "success",
        text: invoiceId
          ? `Pedido #${orderNumber} atualizado! Você já pode abrir a NF-e e clicar em "Reenviar Corrigida".`
          : `Pedido #${orderNumber} atualizado com sucesso.`,
      });
      router.refresh();
    });
  }

  const clientById = useMemo(
    () => new Map(clients.map((c) => [c.id, c.name] as const)),
    [clients],
  );
  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p] as const)),
    [products],
  );

  const draftCount = orders.filter((o) => o.status === "draft").length;
  const confirmedCount = orders.filter(
    (o) => o.status === "confirmed" || o.status === "invoiced",
  ).length;
  const totalVolume = orders
    .filter((o) => o.status !== "canceled")
    .reduce((acc, o) => acc + Number(o.totalOrderAmount), 0);

  const previewTotal = useMemo(() => {
    const itemsTotal = lines.reduce((acc, line) => {
      const q = Number(line.quantity || 0);
      const p = Number(line.unitPrice || 0);
      const d = Number(line.discount || 0);
      return acc + Math.max(0, q * p - d);
    }, 0);
    return Math.max(
      0,
      itemsTotal + Number(freightAmount || 0) - Number(discountAmount || 0),
    );
  }, [lines, freightAmount, discountAmount]);

  function applyFilters(nextQ: string, nextStatus: string, nextOp: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextStatus !== "all") params.set("status", nextStatus);
    if (nextOp !== "all") params.set("operationType", nextOp);
    const qs = params.toString();
    router.push(qs ? `/sales?${qs}` : "/sales");
  }

  function addLine() {
    const prod = products[0];
    setLines((prev) => [
      ...prev,
      {
        productId: prod?.id ?? "",
        quantity: "1",
        unitPrice: prod ? String(Number(prod.unitPrice)) : "0",
        discount: "0",
        serialNumbers: "",
      },
    ]);
  }

  function updateLine(idx: number, patch: Partial<DraftLineItem>) {
    setLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
  }

  function removeLine(idx: number) {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  }

  function submitOrder(confirmImmediately: boolean) {
    setFormError(null);
    setFeedback(null);

    startTransition(async () => {
      const res = await createSalesOrderAction({
        order: {
          clientId,
          issuerId: issuerId || null,
          stockLocationId: stockLocationId || null,
          operationType,
          freightAmount: Number(freightAmount || 0),
          discountAmount: Number(discountAmount || 0),
          paymentMethod,
          installmentsCount: Number(installmentsCount || 1),
          firstDueDate: firstDueDate || null,
          bankAccountId: bankAccountId || null,
          categoryId: categoryId || null,
          notes: notes || null,
        },
        items: lines.map((line) => ({
          productId: line.productId,
          quantity: Number(line.quantity || 0),
          unitPrice: Number(line.unitPrice || 0),
          discount: Number(line.discount || 0),
          serialNumbers: line.serialNumbers,
        })),
        confirmImmediately,
      });

      if (res.error && !res.success) {
        setFormError(res.error);
        return;
      }

      setDialogOpen(false);
      setNotes("");
      setFeedback({
        kind: res.error ? "error" : "success",
        text:
          res.error ??
          (confirmImmediately
            ? "Pedido confirmado! Estoque baixado e títulos/ativos gerados."
            : "Pedido salvo como rascunho."),
      });
      router.refresh();
    });
  }

  function handleConfirm(order: SalesOrderRecord) {
    if (
      !confirm(
        `Confirmar Pedido #${order.orderNumber}? Isso dará baixa no estoque e gerará o financeiro/comodato automaticamente.`,
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await confirmSalesOrderAction(order.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({
          kind: "success",
          text: `Pedido #${order.orderNumber} confirmado com sucesso!`,
        });
        router.refresh();
      }
    });
  }

  function handleCancel(order: SalesOrderRecord) {
    if (!confirm(`Cancelar o rascunho do Pedido #${order.orderNumber}?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelSalesOrderAction(order.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: `Pedido #${order.orderNumber} cancelado.` });
        router.refresh();
      }
    });
  }

  function handleEmitNfe(order: SalesOrderRecord) {
    const targetIssuerId =
      (order.issuerId && enabledNfeIssuerIds.includes(order.issuerId)
        ? order.issuerId
        : enabledNfeIssuerIds[0]) ?? "";
    if (!targetIssuerId) {
      setFeedback({
        kind: "error",
        text: "Nenhum emissor habilitado para NF-e (Modelo 55). Ative NF-e em Emissores primeiro.",
      });
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await emitProductInvoiceFromSalesOrderAction({
        salesOrderId: order.id,
        issuerId: targetIssuerId,
        finNfe: 1,
        indPres: order.operationType === "sale" ? 1 : 0,
      });
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error });
        return;
      }
      setFeedback({
        kind: res.status === "authorized" ? "success" : "error",
        text: res.message,
      });
      router.push(`/product-invoices/${res.invoiceId}`);
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pedidos de Venda & Remessas"
        description="Vendas de equipamentos, remessas em comodato e garantia integradas ao estoque, ativos e contas a receber."
        actions={
          <Button
            onClick={() => {
              setFormError(null);
              setDialogOpen(true);
            }}
            disabled={clients.length === 0 || products.length === 0}
            className="gap-2"
          >
            <PlusIcon className="h-4 w-4" />
            Novo pedido
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Total de pedidos</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Rascunhos</p>
            <p className="mt-1 text-2xl font-bold text-muted-foreground">{draftCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Confirmados / Faturados</p>
            <p className="mt-1 text-2xl font-bold text-primary">{confirmedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Volume ativo</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {formatCurrency(totalVolume)}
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

      <Card>
        <CardContent className="p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters(searchText, statusFilter, opFilter);
            }}
            className="flex flex-col gap-3 md:flex-row md:items-center"
          >
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar por nº do pedido ou observação..."
                className="pl-9"
              />
            </div>
            <Select
              value={opFilter}
              onValueChange={(v) => {
                setOpFilter(v);
                applyFilters(searchText, statusFilter, v);
              }}
            >
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="Operação" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas operações</SelectItem>
                {Object.entries(salesOrderOperationTypeLabels).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                applyFilters(searchText, v, opFilter);
              }}
            >
              <SelectTrigger className="w-full md:w-44">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                {Object.entries(salesOrderStatusLabels).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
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

      <Card>
        <CardContent className="p-0">
          {orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
              <ShoppingCartIcon className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                Nenhum pedido registrado ainda
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                Crie pedidos de venda de equipamentos ou remessas em comodato. Ao confirmar, o Facila baixa o estoque, registra os seriais e gera as parcelas no contas a receber.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead># Pedido</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Operação</TableHead>
                  <TableHead>Condição</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => {
                  const activeInvoice = order.activeProductInvoiceId
                    ? invoiceSummaryById[order.activeProductInvoiceId]
                    : undefined;
                  const activeInvoiceMeta = activeInvoice
                    ? getProductInvoiceStatusMeta(activeInvoice.status)
                    : null;
                  const canDownloadDanfe =
                    activeInvoice?.status === "authorized" ||
                    activeInvoice?.status === "cancelled";

                  return (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-sm font-semibold text-navy">
                      #{order.orderNumber}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      {clientById.get(order.clientId) ?? "Cliente"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {salesOrderOperationTypeLabels[order.operationType]}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {order.operationType === "sale"
                        ? `${order.installmentsCount}x (${salesOrderPaymentMethodLabels[order.paymentMethod] ?? order.paymentMethod})`
                        : "Sem cobrança"}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-foreground">
                      {formatCurrency(Number(order.totalOrderAmount))}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            order.status === "confirmed" || order.status === "invoiced"
                              ? "bg-primary/10 text-primary"
                              : order.status === "canceled"
                                ? "bg-destructive/10 text-destructive"
                                : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {salesOrderStatusLabels[order.status as SalesOrderStatus]}
                        </span>
                        {activeInvoice && activeInvoiceMeta ? (
                          <Link
                            href={`/product-invoices/${activeInvoice.id}`}
                            title={activeInvoice.xMotivo ?? undefined}
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-85 ${activeInvoiceMeta.badgeClass}`}
                          >
                            NF-e #{activeInvoice.number} · {activeInvoiceMeta.label}
                          </Link>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      {order.status === "draft" ? (
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => openEditOrder(order)}
                            disabled={isPending}
                            title="Editar pedido"
                          >
                            <PencilIcon className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            onClick={() => handleConfirm(order)}
                            disabled={isPending}
                          >
                            <CheckCircle2Icon className="h-3.5 w-3.5 text-primary" />
                            Confirmar
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleCancel(order)}
                            disabled={isPending}
                            title="Cancelar rascunho"
                          >
                            <XCircleIcon className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : order.activeProductInvoiceId ? (
                        <div className="flex justify-end gap-1">
                          {order.status === "confirmed" ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-muted-foreground hover:text-foreground"
                              onClick={() => openEditOrder(order)}
                              disabled={isPending}
                              title="Editar dados do pedido"
                            >
                              <PencilIcon className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                          <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" asChild>
                            <Link href={`/product-invoices/${order.activeProductInvoiceId}`}>
                              <FileCode2Icon className="h-3.5 w-3.5 text-primary" />
                              {activeInvoice?.status === "rejected" ? "Corrigir NF-e" : "Ver NF-e"}
                            </Link>
                          </Button>
                          {canDownloadDanfe ? (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              title="Baixar DANFE PDF"
                              asChild
                            >
                              <a
                                href={`/api/product-invoices/${order.activeProductInvoiceId}/file?kind=danfe`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <FileTextIcon className="h-3.5 w-3.5" />
                              </a>
                            </Button>
                          ) : null}
                        </div>
                      ) : order.status === "confirmed" ? (
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground"
                            onClick={() => openEditOrder(order)}
                            disabled={isPending}
                            title="Editar dados do pedido"
                          >
                            <PencilIcon className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 text-xs"
                            onClick={() => handleEmitNfe(order)}
                            disabled={isPending}
                          >
                            <FileCode2Icon className="h-3.5 w-3.5 text-primary" />
                            Emitir NF-e
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Novo Pedido / Remessa de Equipamentos</DialogTitle>
            <DialogDescription>
              Estrutura compatível com o futuro motor de NF-e (Modelo 55), já integrada ao estoque, comodato e contas a receber.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Cliente *</Label>
                <Select value={clientId} onValueChange={setClientId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione um cliente" />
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
                <Label>Operação *</Label>
                <Select
                  value={operationType}
                  onValueChange={(v) => setOperationType(v as SalesOrderOperationType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(salesOrderOperationTypeLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Local de saída (Estoque)</Label>
                <Select value={stockLocationId} onValueChange={setStockLocationId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Emissor</Label>
                <Select
                  value={issuerId || "none"}
                  onValueChange={(v) => setIssuerId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem emissor</SelectItem>
                    {issuers.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Categoria DRE</Label>
                <Select
                  value={categoryId || "none"}
                  onValueChange={(v) => setCategoryId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Padrão</SelectItem>
                    {incomeCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Itens do pedido */}
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Itens / Equipamentos
                </p>
                <Button type="button" variant="outline" size="sm" onClick={addLine} className="gap-1">
                  <PlusIcon className="h-3.5 w-3.5" />
                  Adicionar item
                </Button>
              </div>

              {lines.map((line, idx) => (
                <div key={idx} className="space-y-2 rounded-lg border bg-muted/20 p-3">
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <Label className="text-xs">Produto</Label>
                      <Select
                        value={line.productId}
                        onValueChange={(val) => {
                          const prod = productById.get(val);
                          updateLine(idx, {
                            productId: val,
                            unitPrice: prod ? String(Number(prod.unitPrice)) : line.unitPrice,
                          });
                        }}
                      >
                        <SelectTrigger className="mt-1">
                          <SelectValue placeholder="Selecione" />
                        </SelectTrigger>
                        <SelectContent>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.sku} — {p.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Qtd</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min={0.01}
                        className="mt-1"
                        value={line.quantity}
                        onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Unit. (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        className="mt-1"
                        value={line.unitPrice}
                        onChange={(e) => updateLine(idx, { unitPrice: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Label className="text-xs">Desc. (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        className="mt-1"
                        value={line.discount}
                        onChange={(e) => updateLine(idx, { discount: e.target.value })}
                      />
                    </div>
                    <div className="flex items-end justify-end sm:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-muted-foreground hover:text-destructive"
                        onClick={() => removeLine(idx)}
                        disabled={lines.length <= 1}
                      >
                        <Trash2Icon className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <Input
                      value={line.serialNumbers}
                      onChange={(e) => updateLine(idx, { serialNumbers: e.target.value })}
                      placeholder="Números de série / IMEI (opcional, separados por vírgula — cria ativos automaticamente)"
                      className="text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>

            {operationType === "sale" ? (
              <div className="grid gap-4 border-t pt-4 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label>Pagamento</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="boleto">Boleto</SelectItem>
                      <SelectItem value="pix">Pix</SelectItem>
                      <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
                      <SelectItem value="debit_card">Cartão de Débito</SelectItem>
                      <SelectItem value="transfer">Transferência</SelectItem>
                      <SelectItem value="cash">Dinheiro</SelectItem>
                      <SelectItem value="other">Outros</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Parcelas</Label>
                  <Input
                    type="number"
                    min={1}
                    max={48}
                    value={installmentsCount}
                    onChange={(e) => setInstallmentsCount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>1º Vencimento</Label>
                  <Input
                    type="date"
                    value={firstDueDate}
                    onChange={(e) => setFirstDueDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Conta Bancária</Label>
                  <Select
                    value={bankAccountId || "none"}
                    onValueChange={(v) => setBankAccountId(v === "none" ? "" : v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Opcional" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Padrão</SelectItem>
                      {bankAccounts.map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Frete (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={freightAmount}
                  onChange={(e) => setFreightAmount(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Desconto geral (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                />
              </div>
              <div className="flex flex-col justify-end rounded-lg border bg-sky/20 px-4 py-2 text-right">
                <span className="text-xs text-muted-foreground">Total estimado</span>
                <span className="text-lg font-bold text-navy">
                  {formatCurrency(previewTotal)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Observações</Label>
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Detalhes de entrega, referência do contrato ou OS..."
              />
            </div>

            {formError ? <p className="text-sm font-medium text-destructive">{formError}</p> : null}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => submitOrder(false)}
                disabled={isPending}
              >
                Salvar rascunho
              </Button>
              <Button
                type="button"
                onClick={() => submitOrder(true)}
                disabled={isPending}
              >
                {isPending ? "Processando..." : "Criar e confirmar agora"}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(editingOrder)}
        onOpenChange={(open) => {
          if (!open) setEditingOrder(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              Editar Pedido #{editingOrder?.orderNumber ?? ""}
            </DialogTitle>
            <DialogDescription>
              Ajuste forma de pagamento, vencimento, frete ou dados fiscais antes de reenviar a NF-e.
            </DialogDescription>
          </DialogHeader>

          {editingOrder ? (
            <form onSubmit={submitEditOrder} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Emissor</Label>
                  <Select
                    value={editValues.issuerId || "none"}
                    onValueChange={(v) =>
                      setEditValues((prev) => ({ ...prev, issuerId: v === "none" ? "" : v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Opcional" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem emissor</SelectItem>
                      {issuers.map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Natureza da operação (NF-e)</Label>
                  <Input
                    value={editValues.natOp}
                    onChange={(e) =>
                      setEditValues((prev) => ({ ...prev, natOp: e.target.value }))
                    }
                    maxLength={60}
                    placeholder="Venda de mercadoria"
                  />
                </div>
              </div>

              {editingOrder.operationType === "sale" ? (
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Forma de pagamento</Label>
                    <Select
                      value={editValues.paymentMethod}
                      onValueChange={(v) =>
                        setEditValues((prev) => ({ ...prev, paymentMethod: v }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="boleto">Boleto</SelectItem>
                        <SelectItem value="pix">Pix</SelectItem>
                        <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
                        <SelectItem value="debit_card">Cartão de Débito</SelectItem>
                        <SelectItem value="transfer">Transferência</SelectItem>
                        <SelectItem value="cash">Dinheiro</SelectItem>
                        <SelectItem value="other">Outros</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Parcelas</Label>
                    <Input
                      type="number"
                      min={1}
                      max={48}
                      value={editValues.installmentsCount}
                      onChange={(e) =>
                        setEditValues((prev) => ({
                          ...prev,
                          installmentsCount: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>1º Vencimento</Label>
                    <Input
                      type="date"
                      value={editValues.firstDueDate}
                      onChange={(e) =>
                        setEditValues((prev) => ({ ...prev, firstDueDate: e.target.value }))
                      }
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Modalidade de frete</Label>
                  <Select
                    value={editValues.freightMode}
                    onValueChange={(v) =>
                      setEditValues((prev) => ({ ...prev, freightMode: v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(salesOrderFreightModeLabels).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Qtd. de volumes</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editValues.volumesCount}
                    onChange={(e) =>
                      setEditValues((prev) => ({ ...prev, volumesCount: e.target.value }))
                    }
                    placeholder="Opcional"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Transportadora (nome)</Label>
                  <Input
                    value={editValues.carrierName}
                    onChange={(e) =>
                      setEditValues((prev) => ({ ...prev, carrierName: e.target.value }))
                    }
                    placeholder="Opcional"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>CPF / CNPJ Transportadora</Label>
                  <Input
                    value={editValues.carrierDocument}
                    onChange={(e) =>
                      setEditValues((prev) => ({ ...prev, carrierDocument: e.target.value }))
                    }
                    placeholder="Opcional"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Informações complementares (NF-e)</Label>
                <Input
                  value={editValues.additionalInfo}
                  onChange={(e) =>
                    setEditValues((prev) => ({ ...prev, additionalInfo: e.target.value }))
                  }
                  placeholder="Observações fiscais impressas na DANFE..."
                />
              </div>

              <div className="space-y-1.5">
                <Label>Observações internas</Label>
                <Input
                  value={editValues.notes}
                  onChange={(e) =>
                    setEditValues((prev) => ({ ...prev, notes: e.target.value }))
                  }
                  placeholder="Detalhes de entrega ou referência..."
                />
              </div>

              {editError ? (
                <p className="text-sm font-medium text-destructive">{editError}</p>
              ) : null}

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingOrder(null)}
                  disabled={isPending}
                >
                  Cancelar
                </Button>
                {editingOrder.activeProductInvoiceId ? (
                  <Button type="button" variant="secondary" asChild>
                    <Link href={`/product-invoices/${editingOrder.activeProductInvoiceId}`}>
                      Ir para a NF-e
                    </Link>
                  </Button>
                ) : null}
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Salvando..." : "Salvar alterações"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
