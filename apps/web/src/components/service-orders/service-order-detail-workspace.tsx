"use client";

import type {
  ServiceOrderBillingMode,
  ServiceOrderPriority,
  ServiceOrderStatus,
  VoiceCloseAiResult,
} from "@facila/shared";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CameraIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileCode2Icon,
  FileDownIcon,
  FileTextIcon,
  MailIcon,
  MapPinIcon,
  MessageCircleIcon,
  NavigationIcon,
  PenToolIcon,
  PlusIcon,
  ReceiptIcon,
  SendIcon,
  StarIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { emitProductInvoiceFromSalesOrderAction } from "@/actions/product-invoices";
import {
  deleteServiceOrderAttachmentAction,
  uploadServiceOrderAttachmentAction,
} from "@/actions/service-order-attachments";
import { answerChecklistItemAction } from "@/actions/service-order-checklists";
import { postServiceOrderCommentAction } from "@/actions/service-order-events";
import {
  addServiceOrderItemAction,
  removeServiceOrderItemAction,
} from "@/actions/service-order-items";
import {
  invoiceAndCloseServiceOrderAction,
  saveServiceOrderReportAction,
  sendServiceOrderMagicLinkEmailAction,
  transitionServiceOrderAction,
  updateServiceOrderScheduleAction,
} from "@/actions/service-orders";
import { PageHeader } from "@/components/page-header";
import { VoiceClosePanel } from "@/components/service-orders/voice-close-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/format-currency";
import { getProductInvoiceStatusMeta } from "@/lib/nfe/status-ui";
import {
  buildWhatsAppShareUrl,
  buildWhatsAppStatusMessage,
  computeSlaState,
  serviceOrderBillingModeLabels,
  serviceOrderPriorityLabels,
  serviceOrderStatusBadgeClasses,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";
import type { ProductOption } from "@/server/dal/products";
import type { ServiceOrderChecklistEntry } from "@/server/db/schema/service-order-checklists";

type ServiceOrderDetailWorkspaceProps = {
  canManage: boolean;
  companyName: string;
  publicUrl: string;
  qrDataUrl: string | null;
  order: {
    id: string;
    code: string;
    title: string;
    description: string | null;
    status: ServiceOrderStatus;
    priority: ServiceOrderPriority;
    publicToken: string;
    assignedTechnicianId: string | null;
    slaResolutionDueAt: string | null;
    scheduledStartAt: string | null;
    checkedInAt: string | null;
    completedAt: string | null;
    laborMinutes: number | null;
    quoteApprovedAt: string | null;
    quoteApprovedByName: string | null;
    technicalReport: string | null;
    customerSummary: string | null;
    internalNotes: string | null;
    customerSignedAt: string | null;
    customerSignedByName: string | null;
    customerSignatureDataUrl: string | null;
    customerRating: number | null;
    customerFeedback: string | null;
    reworkOfServiceOrderId: string | null;
  };
  client: { id: string; name: string; phone: string | null; email: string | null };
  address: { label: string; latitude: number | null; longitude: number | null } | null;
  contractName: string | null;
  typeName: string | null;
  defaultBillingMode: ServiceOrderBillingMode;
  technicianName: string | null;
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
    approvalStatus: "pre_approved" | "pending_customer" | "approved" | "rejected";
    stockDeductedAt: string | null;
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
    visibility: "internal" | "public";
    actorLabel: string | null;
    message: string;
    createdAt: string;
  }>;
  attachments: Array<{
    id: string;
    kind: string;
    visibility: "internal" | "public";
    fileName: string;
    mimeType: string;
    caption: string | null;
    createdAt: string;
    url: string | null;
  }>;
  products: ProductOption[];
  services: Array<{ id: string; code: string; name: string; unit: string; unitPrice: string }>;
  locations: Array<{ id: string; name: string }>;
  technicians: Array<{ userId: string; name: string }>;
  linkedSalesOrders: Array<{
    id: string;
    orderNumber: number;
    operationType: string;
    natOp: string;
    status: string;
    totalAmount: number;
    issuerId: string | null;
    activeProductInvoiceId: string | null;
  }>;
  linkedProductInvoices: Array<{
    id: string;
    salesOrderId: string | null;
    series: number;
    number: number;
    status: string;
    environment: "homologacao" | "producao";
    hasAccessKey: boolean;
  }>;
  enabledNfeIssuerIds: string[];
};

export function ServiceOrderDetailWorkspace({
  canManage,
  companyName,
  publicUrl,
  qrDataUrl,
  order,
  client,
  address,
  contractName,
  typeName,
  defaultBillingMode,
  technicianName,
  items,
  checklists,
  events,
  attachments,
  products,
  services,
  locations,
  technicians,
  linkedSalesOrders,
  linkedProductInvoices,
  enabledNfeIssuerIds,
}: ServiceOrderDetailWorkspaceProps) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Add item form
  const [itemKind, setItemKind] = useState<"product" | "service">("product");
  const [selectedCatalogId, setSelectedCatalogId] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemUnit, setItemUnit] = useState("UN");
  const [itemQty, setItemQty] = useState("1");
  const [itemPrice, setItemPrice] = useState("0");
  const [itemSerials, setItemSerials] = useState("");
  const [itemLocationId, setItemLocationId] = useState(locations[0]?.id ?? "");
  const [itemBillingMode, setItemBillingMode] =
    useState<ServiceOrderBillingMode>(defaultBillingMode);
  const [requiresExtraApproval, setRequiresExtraApproval] = useState(false);

  // Report & Signature
  const [technicalReport, setTechnicalReport] = useState(order.technicalReport ?? "");
  const [customerSummary, setCustomerSummary] = useState(order.customerSummary ?? "");
  const [laborMinutes, setLaborMinutes] = useState(
    order.laborMinutes ? String(order.laborMinutes) : "",
  );
  const [signedByName, setSignedByName] = useState(order.customerSignedByName ?? "");
  const [hasDrawnSignature, setHasDrawnSignature] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // Comment
  const [commentVisibility, setCommentVisibility] = useState<"internal" | "public">("internal");
  const [commentText, setCommentText] = useState("");

  // Schedule
  const [assignTechId, setAssignTechId] = useState(order.assignedTechnicianId ?? "");

  // Attachment upload
  const [uploadKind, setUploadKind] = useState("photo_after");
  const [uploadCaption, setUploadCaption] = useState("");

  const sla = computeSlaState(order.slaResolutionDueAt, order.status);
  const whatsappText = buildWhatsAppStatusMessage({
    clientName: client.name,
    companyName,
    code: order.code,
    title: order.title,
    status: order.status,
    technicianName,
    publicUrl,
  });
  const whatsappUrl = buildWhatsAppShareUrl(client.phone, whatsappText);

  const billableTotal = items
    .filter(
      (i) =>
        i.approvalStatus !== "rejected" &&
        (i.billingMode === "billable_now" || i.billingMode === "billable_next_cycle"),
    )
    .reduce((acc, i) => acc + i.totalPrice, 0);

  function handleTransition(nextStatus: ServiceOrderStatus, captureGps = false) {
    setFeedback(null);
    const execute = (coords?: { latitude: number; longitude: number }) => {
      startTransition(async () => {
        const res = await transitionServiceOrderAction({
          serviceOrderId: order.id,
          nextStatus,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
        });
        if (res.error) {
          setFeedback({ kind: "error", text: res.error });
        } else {
          setFeedback({
            kind: "success",
            text: `Status atualizado para "${serviceOrderStatusLabels[nextStatus]}".`,
          });
          router.refresh();
        }
      });
    };

    if (captureGps && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          execute({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
        () => execute(),
        { timeout: 4000 },
      );
    } else {
      execute();
    }
  }

  function handleCatalogPick(id: string) {
    setSelectedCatalogId(id);
    if (itemKind === "product") {
      const prod = products.find((p) => p.id === id);
      if (prod) {
        setItemDesc(prod.name);
        setItemUnit(prod.unit);
        setItemPrice(String(Number(prod.unitPrice)));
      }
    } else {
      const svc = services.find((s) => s.id === id);
      if (svc) {
        setItemDesc(svc.name);
        setItemUnit(svc.unit);
        setItemPrice(String(Number(svc.unitPrice)));
      }
    }
  }

  function handleAddItem(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await addServiceOrderItemAction({
        serviceOrderId: order.id,
        itemKind,
        productId: itemKind === "product" ? selectedCatalogId || null : null,
        serviceCatalogId: itemKind === "service" ? selectedCatalogId || null : null,
        stockLocationId: itemKind === "product" ? itemLocationId || null : null,
        description: itemDesc,
        unit: itemUnit,
        quantity: Number(itemQty || 1),
        unitPrice: Number(itemPrice || 0),
        serialNumbers: itemSerials,
        billingMode: itemBillingMode,
        approvalStatus:
          requiresExtraApproval || order.status === "quote_pending"
            ? "pending_customer"
            : "pre_approved",
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setSelectedCatalogId("");
        setItemDesc("");
        setItemQty("1");
        setItemPrice("0");
        setItemSerials("");
        setRequiresExtraApproval(false);
        setFeedback({ kind: "success", text: "Item adicionado à OS." });
        router.refresh();
      }
    });
  }

  function handleChecklistAnswer(
    checklistId: string,
    itemId: string,
    status: "ok" | "fail" | "na",
    note?: string,
  ) {
    startTransition(async () => {
      await answerChecklistItemAction({ checklistId, itemId, status, note });
      router.refresh();
    });
  }

  function handleSaveReport(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const sigDataUrl =
      hasDrawnSignature && canvasRef.current
        ? canvasRef.current.toDataURL("image/png")
        : undefined;

    startTransition(async () => {
      const res = await saveServiceOrderReportAction({
        serviceOrderId: order.id,
        technicalReport,
        customerSummary,
        laborMinutes: laborMinutes ? Number(laborMinutes) : null,
        customerSignedByName: signedByName || null,
        customerSignatureDataUrl: sigDataUrl,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setHasDrawnSignature(false);
        setFeedback({ kind: "success", text: "Laudo e assinatura salvos com sucesso." });
        router.refresh();
      }
    });
  }

  function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim()) return;
    startTransition(async () => {
      const res = await postServiceOrderCommentAction({
        serviceOrderId: order.id,
        visibility: commentVisibility,
        message: commentText,
      });
      if (!res.error) {
        setCommentText("");
        router.refresh();
      }
    });
  }

  function handleUploadAttachment(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    formData.set("serviceOrderId", order.id);
    formData.set("kind", uploadKind);
    formData.set("visibility", "public");
    formData.set("caption", uploadCaption);

    setFeedback(null);
    startTransition(async () => {
      const res = await uploadServiceOrderAttachmentAction(formData);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        form.reset();
        setUploadCaption("");
        setFeedback({ kind: "success", text: "Evidência enviada para a OS." });
        router.refresh();
      }
    });
  }

  function handleInvoiceClose() {
    if (
      !confirm(
        `Faturar e encerrar ${order.code}? Isso dará baixa automática no estoque, registrará ativos em comodato/venda e gerará o Contas a Receber para itens faturáveis.`,
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await invoiceAndCloseServiceOrderAction(order.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({
          kind: "success",
          text: `${order.code} encerrada! Estoque, ativos e financeiro integrados automaticamente.`,
        });
        router.refresh();
      }
    });
  }

  function handleSendEmail() {
    setFeedback(null);
    startTransition(async () => {
      const res = await sendServiceOrderMagicLinkEmailAction(order.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: `Link mágico enviado por e-mail para ${client.email}.` });
        router.refresh();
      }
    });
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  }

  // Canvas signature drawing handlers
  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    if (!ctx2d) return;
    const rect = canvas.getBoundingClientRect();
    isDrawingRef.current = true;
    ctx2d.beginPath();
    ctx2d.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  }

  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx2d = canvasRef.current.getContext("2d");
    if (!ctx2d) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx2d.lineWidth = 2;
    ctx2d.lineCap = "round";
    ctx2d.strokeStyle = "#003366";
    ctx2d.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx2d.stroke();
    setHasDrawnSignature(true);
  }

  function endDraw() {
    isDrawingRef.current = false;
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx2d = canvas.getContext("2d");
    ctx2d?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnSignature(false);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${order.code} — ${order.title}`}
        description={`${client.name}${typeName ? ` · ${typeName}` : ""}`}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href={canManage ? "/service-orders" : "/field"}>
                <ArrowLeftIcon className="h-4 w-4" />
                Voltar
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <a
                href={`/api/public/service-orders/${order.publicToken}/report.pdf`}
                target="_blank"
                rel="noreferrer"
              >
                <FileDownIcon className="h-4 w-4" />
                PDF Laudo
              </a>
            </Button>
          </div>
        }
      />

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

      {/* Barra de Fluxo — Regra dos 3 Toques */}
      <Card className="border-primary/30">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${serviceOrderStatusBadgeClasses[order.status]}`}
            >
              {serviceOrderStatusLabels[order.status]}
            </span>
            <span className="text-xs text-muted-foreground">
              Prioridade: <strong>{serviceOrderPriorityLabels[order.priority]}</strong>
            </span>
            {sla === "breached" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2.5 py-0.5 text-xs font-semibold text-destructive">
                <AlertTriangleIcon className="h-3.5 w-3.5" />
                SLA Estourado
              </span>
            ) : null}
            {order.quoteApprovedAt ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">
                <CheckCircle2Icon className="h-3.5 w-3.5" />
                Aprovada por {order.quoteApprovedByName}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {order.status === "open" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => handleTransition("quote_pending")}
                >
                  Enviar p/ Orçamento
                </Button>
                <Button
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleTransition("scheduled")}
                >
                  Agendar OS
                </Button>
              </>
            ) : null}

            {order.status === "scheduled" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => handleTransition("en_route")}
                >
                  Iniciar Deslocamento
                </Button>
                <Button
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleTransition("in_progress", true)}
                >
                  Check-in GPS (Iniciar)
                </Button>
              </>
            ) : null}

            {order.status === "en_route" ? (
              <Button
                size="sm"
                disabled={isPending}
                onClick={() => handleTransition("in_progress", true)}
              >
                Cheguei — Check-in GPS
              </Button>
            ) : null}

            {order.status === "in_progress" ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => handleTransition("awaiting_parts")}
                >
                  Aguard. Peça
                </Button>
                <Button
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleTransition("completed")}
                >
                  Concluir Atendimento
                </Button>
              </>
            ) : null}

            {order.status === "awaiting_parts" || order.status === "awaiting_approval" ? (
              <Button
                size="sm"
                disabled={isPending}
                onClick={() => handleTransition("in_progress")}
              >
                Retomar Execução
              </Button>
            ) : null}

            {order.status === "completed" && canManage ? (
              <Button
                size="sm"
                disabled={isPending}
                onClick={handleInvoiceClose}
                className="gap-1.5 bg-navy text-primary-foreground hover:bg-navy-deep"
              >
                <ReceiptIcon className="h-4 w-4" />
                Faturar &amp; Encerrar (Estoque + Financeiro)
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* Layout Split-View Job Diary */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* COLUNA PRINCIPAL (8 cols) */}
        <div className="space-y-6 lg:col-span-8">
          {/* Descrição */}
          {order.description ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-navy">
                  Relato / Solicitação Inicial
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm whitespace-pre-wrap text-foreground">
                {order.description}
              </CardContent>
            </Card>
          ) : null}

          {/* Checklists Condicionais */}
          {checklists.map((cl) => (
            <Card key={cl.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">{cl.title}</CardTitle>
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
                    {cl.completedCount} / {cl.totalCount}
                  </span>
                </div>
                {cl.hasNonConformity ? (
                  <CardDescription className="font-medium text-destructive">
                    Atenção: não-conformidade detectada — registre evidência ou lance aditivo abaixo.
                  </CardDescription>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-2.5">
                {cl.items.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-lg border p-3 ${
                      item.status === "fail"
                        ? "border-destructive/40 bg-destructive/5"
                        : item.status === "ok"
                          ? "border-primary/30 bg-sky/15"
                          : "bg-card"
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <p className="text-sm font-medium text-foreground">{item.label}</p>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant={item.status === "ok" ? "default" : "outline"}
                          className="h-7 px-2.5 text-xs"
                          disabled={isPending}
                          onClick={() => handleChecklistAnswer(cl.id, item.id, "ok")}
                        >
                          <CheckIcon className="mr-1 h-3 w-3" />
                          OK
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={item.status === "fail" ? "destructive" : "outline"}
                          className="h-7 px-2.5 text-xs"
                          disabled={isPending}
                          onClick={() => handleChecklistAnswer(cl.id, item.id, "fail")}
                        >
                          <XIcon className="mr-1 h-3 w-3" />
                          Falha
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={item.status === "na" ? "secondary" : "ghost"}
                          className="h-7 px-2 text-xs"
                          disabled={isPending}
                          onClick={() => handleChecklistAnswer(cl.id, item.id, "na")}
                        >
                          N/A
                        </Button>
                      </div>
                    </div>
                    {item.status === "fail" && item.onFail ? (
                      <p className="mt-1.5 text-xs font-medium text-destructive">
                        {[
                          item.onFail.requirePhoto ? "Foto obrigatória recomendada" : null,
                          item.onFail.suggestFollowUp
                            ? "Sugerir orçamento extra / troca de peça"
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}

          {/* Peças, Equipamentos & Serviços */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">Peças, Equipamentos &amp; Serviços</CardTitle>
                  <CardDescription>
                    Defina se cada item é coberto por contrato, comodato, garantia ou faturável avulso.
                  </CardDescription>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Total faturável</p>
                  <p className="text-base font-bold text-navy">
                    {formatCurrency(billableTotal)}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {items.length > 0 ? (
                <div className="divide-y rounded-lg border">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{item.description}</span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {serviceOrderBillingModeLabels[item.billingMode]}
                          </span>
                          {item.approvalStatus === "pending_customer" ? (
                            <span className="rounded bg-warning-soft px-1.5 py-0.5 text-[11px] font-semibold text-warning">
                              Aguard. aprovação
                            </span>
                          ) : item.approvalStatus === "approved" ? (
                            <span className="rounded bg-success-soft px-1.5 py-0.5 text-[11px] font-semibold text-success">
                              Aprovado
                            </span>
                          ) : item.approvalStatus === "rejected" ? (
                            <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-[11px] font-semibold text-destructive">
                              Recusado
                            </span>
                          ) : null}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                          {item.serialNumbers.length > 0
                            ? ` · S/N: ${item.serialNumbers.join(", ")}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {formatCurrency(item.totalPrice)}
                        </span>
                        {order.status !== "invoiced" ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() =>
                              startTransition(async () => {
                                await removeServiceOrderItemAction(order.id, item.id);
                                router.refresh();
                              })
                            }
                          >
                            <Trash2Icon className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {order.status !== "invoiced" && order.status !== "canceled" ? (
                <form
                  onSubmit={handleAddItem}
                  className="space-y-3 rounded-lg border bg-muted/20 p-3.5"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Lançar Peça ou Serviço
                  </p>
                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <Select
                        value={itemKind}
                        onValueChange={(v) => {
                          setItemKind(v as "product" | "service");
                          setSelectedCatalogId("");
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="product">Peça / Equip.</SelectItem>
                          <SelectItem value="service">Mão de Obra</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-5">
                      <Select value={selectedCatalogId} onValueChange={handleCatalogPick}>
                        <SelectTrigger>
                          <SelectValue placeholder="Escolher do catálogo..." />
                        </SelectTrigger>
                        <SelectContent>
                          {itemKind === "product"
                            ? products.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.sku} — {p.name}
                                </SelectItem>
                              ))
                            : services.map((s) => (
                                <SelectItem key={s.id} value={s.id}>
                                  {s.code} — {s.name}
                                </SelectItem>
                              ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-4">
                      <Select
                        value={itemBillingMode}
                        onValueChange={(v) =>
                          setItemBillingMode(v as ServiceOrderBillingMode)
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(serviceOrderBillingModeLabels).map(([k, label]) => (
                            <SelectItem key={k} value={k}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <Input
                        value={itemDesc}
                        onChange={(e) => setItemDesc(e.target.value)}
                        placeholder="Descrição do item/serviço *"
                        required
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        step="0.01"
                        min={0.01}
                        value={itemQty}
                        onChange={(e) => setItemQty(e.target.value)}
                        placeholder="Qtd"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        placeholder="R$ Unit."
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button type="submit" disabled={isPending} className="w-full gap-1">
                        <PlusIcon className="h-4 w-4" />
                        Add
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {itemKind === "product" ? (
                      <>
                        <Input
                          value={itemSerials}
                          onChange={(e) => setItemSerials(e.target.value)}
                          placeholder="Seriais / IMEI (separados por vírgula)"
                          className="text-xs"
                        />
                        <Select value={itemLocationId} onValueChange={setItemLocationId}>
                          <SelectTrigger className="text-xs">
                            <SelectValue placeholder="Local de saída do estoque" />
                          </SelectTrigger>
                          <SelectContent>
                            {locations.map((l) => (
                              <SelectItem key={l.id} value={l.id}>
                                Retirar de: {l.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </>
                    ) : null}
                  </div>

                  {order.status === "in_progress" ? (
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={requiresExtraApproval}
                        onChange={(e) => setRequiresExtraApproval(e.target.checked)}
                        className="h-3.5 w-3.5 accent-primary"
                      />
                      <span>
                        Solicitar aprovação do cliente no Link Mágico (extra encontrado em campo)
                      </span>
                    </label>
                  ) : null}
                </form>
              ) : null}
            </CardContent>
          </Card>

          {/* Fotos & Evidências (R2) */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CameraIcon className="h-4 w-4 text-primary" />
                Fotos &amp; Evidências ({attachments.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {attachments.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  {attachments.map((att) => (
                    <div key={att.id} className="overflow-hidden rounded-lg border bg-card">
                      {att.url && att.mimeType.startsWith("image/") ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={att.url}
                          alt={att.caption || att.fileName}
                          className="h-36 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-36 items-center justify-center bg-muted/40 text-xs text-muted-foreground">
                          {att.fileName}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-1 p-2 text-xs">
                        <span className="truncate font-medium">
                          {att.caption || att.fileName}
                        </span>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            startTransition(async () => {
                              await deleteServiceOrderAttachmentAction(order.id, att.id);
                              router.refresh();
                            })
                          }
                        >
                          <Trash2Icon className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <form
                onSubmit={handleUploadAttachment}
                className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3 sm:flex-row sm:items-center"
              >
                <Select value={uploadKind} onValueChange={setUploadKind}>
                  <SelectTrigger className="w-full sm:w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="photo_before">Foto Antes</SelectItem>
                    <SelectItem value="photo_during">Durante</SelectItem>
                    <SelectItem value="photo_after">Foto Depois</SelectItem>
                    <SelectItem value="document">Documento</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  name="file"
                  type="file"
                  accept="image/*,application/pdf"
                  required
                  className="flex-1 text-xs"
                />
                <Input
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="Legenda (opcional)"
                  className="sm:w-44"
                />
                <Button type="submit" size="sm" disabled={isPending}>
                  Enviar
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Laudo Técnico & Assinatura Digital */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <PenToolIcon className="h-4 w-4 text-primary" />
                Laudo Técnico &amp; Assinatura Digital
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.status !== "invoiced" && order.status !== "canceled" ? (
                <VoiceClosePanel
                  serviceOrderId={order.id}
                  onApplyResult={async (aiResult: VoiceCloseAiResult, selectedIdx, addFollowUps) => {
                    setTechnicalReport(aiResult.technicalReport);
                    setCustomerSummary(aiResult.customerSummary);
                    if (aiResult.suggestedLaborMinutes) {
                      setLaborMinutes(String(aiResult.suggestedLaborMinutes));
                    }

                    await saveServiceOrderReportAction({
                      serviceOrderId: order.id,
                      technicalReport: aiResult.technicalReport,
                      customerSummary: aiResult.customerSummary,
                      laborMinutes: aiResult.suggestedLaborMinutes ?? (laborMinutes ? Number(laborMinutes) : null),
                    });

                    for (const idx of selectedIdx) {
                      const item = aiResult.detectedItems[idx];
                      if (!item) continue;
                      await addServiceOrderItemAction({
                        serviceOrderId: order.id,
                        itemKind: item.itemKind,
                        productId: item.itemKind === "product" ? item.matchedCatalogId : null,
                        serviceCatalogId: item.itemKind === "service" ? item.matchedCatalogId : null,
                        stockLocationId: item.itemKind === "product" ? (locations[0]?.id ?? null) : null,
                        description: item.description,
                        unit: item.unit,
                        quantity: item.quantity,
                        unitPrice: item.unitPrice,
                        discount: 0,
                        serialNumbers: item.serialNumbers,
                        billingMode: item.billingMode,
                        requestCustomerApproval: false,
                      });
                    }

                    if (addFollowUps && aiResult.followUpOpportunities.length > 0) {
                      const summaryText = aiResult.followUpOpportunities
                        .map((o) => `• ${o.title}${o.notes ? `: ${o.notes}` : ""}`)
                        .join("\n");
                      await postServiceOrderCommentAction({
                        serviceOrderId: order.id,
                        visibility: "internal",
                        message: `Oportunidades comerciais captadas por voz (IA):\n${summaryText}`,
                      });
                    }

                    setFeedback({
                      kind: "success",
                      text: "Fechamento por voz aplicado na OS com sucesso!",
                    });
                    router.refresh();
                  }}
                />
              ) : null}

              <form onSubmit={handleSaveReport} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="techRep">Relato Técnico Detalhado</Label>
                  <textarea
                    id="techRep"
                    rows={3}
                    value={technicalReport}
                    onChange={(e) => setTechnicalReport(e.target.value)}
                    placeholder="Diagnóstico encontrado, testes realizados, ajustes e peças substituídas..."
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="custSum">Resumo amigável para o cliente (vai no Link Mágico e PDF)</Label>
                    <Input
                      id="custSum"
                      value={customerSummary}
                      onChange={(e) => setCustomerSummary(e.target.value)}
                      placeholder="Ex.: Substituída a bateria da central e testado o envio de eventos com sucesso."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="labMin">Tempo trabalhado (min)</Label>
                    <Input
                      id="labMin"
                      type="number"
                      min={0}
                      value={laborMinutes}
                      onChange={(e) => setLaborMinutes(e.target.value)}
                      placeholder="60"
                    />
                  </div>
                </div>

                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="signedName">Assinatura do responsável no local</Label>
                    {!order.customerSignatureDataUrl ? (
                      <Button type="button" variant="ghost" size="sm" onClick={clearCanvas}>
                        Limpar traço
                      </Button>
                    ) : null}
                  </div>
                  <Input
                    id="signedName"
                    value={signedByName}
                    onChange={(e) => setSignedByName(e.target.value)}
                    placeholder="Nome de quem recebeu o atendimento"
                  />
                  {order.customerSignatureDataUrl ? (
                    <div className="rounded-lg border bg-card p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={order.customerSignatureDataUrl}
                        alt="Assinatura coletada"
                        className="max-h-28"
                      />
                      <p className="mt-1 text-xs text-muted-foreground">
                        Assinado por {order.customerSignedByName} em{" "}
                        {order.customerSignedAt
                          ? new Intl.DateTimeFormat("pt-BR", {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(order.customerSignedAt))
                          : ""}
                      </p>
                    </div>
                  ) : (
                    <canvas
                      ref={canvasRef}
                      width={520}
                      height={140}
                      onPointerDown={startDraw}
                      onPointerMove={moveDraw}
                      onPointerUp={endDraw}
                      onPointerLeave={endDraw}
                      className="w-full touch-none rounded-lg border border-dashed bg-background"
                    />
                  )}
                </div>

                <div className="flex justify-end">
                  <Button type="submit" disabled={isPending}>
                    {isPending ? "Salvando..." : "Salvar laudo & assinatura"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Job Diary: Timeline & Chat */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Timeline &amp; Chat da OS</CardTitle>
              <CardDescription>
                Converse internamente com o escritório ou envie atualizações visíveis ao cliente no Link Mágico.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2.5">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-lg border p-3 text-sm ${
                      ev.visibility === "public"
                        ? "border-primary/25 bg-sky/15"
                        : "bg-muted/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {ev.actorLabel || "Equipe"} ·{" "}
                        {ev.visibility === "public" ? "Visível ao cliente" : "Nota interna"}
                      </span>
                      <span>
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(ev.createdAt))}
                      </span>
                    </div>
                    <p className="mt-1 text-foreground">{ev.message}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={handlePostComment} className="space-y-2 border-t pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCommentVisibility("internal")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      commentVisibility === "internal"
                        ? "bg-navy text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    Nota interna
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentVisibility("public")}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      commentVisibility === "public"
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    Mensagem p/ cliente
                  </button>
                </div>
                <div className="flex gap-2">
                  <Input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      commentVisibility === "public"
                        ? "Escreva uma atualização visível no Link Mágico..."
                        : "Escreva uma observação interna para a equipe..."
                    }
                  />
                  <Button type="submit" size="icon" disabled={isPending}>
                    <SendIcon className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* COLUNA LATERAL (4 cols) */}
        <div className="space-y-4 lg:col-span-4">
          {/* Card Link Mágico R$ 0,00 */}
          <Card className="border-primary/40 bg-sky/10">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-navy">
                Link Mágico do Cliente (R$ 0,00)
              </CardTitle>
              <CardDescription className="text-xs">
                Sem login e sem custo de API do WhatsApp: envie pelo seu próprio WhatsApp, por e-mail ou mostre o QR Code.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button asChild className="w-full gap-2">
                <a href={whatsappUrl} target="_blank" rel="noreferrer">
                  <MessageCircleIcon className="h-4 w-4" />
                  Enviar no WhatsApp
                </a>
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyLink}
                  className="gap-1.5"
                >
                  <CopyIcon className="h-3.5 w-3.5" />
                  {copiedLink ? "Copiado!" : "Copiar link"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPending || !client.email}
                  onClick={handleSendEmail}
                  className="gap-1.5"
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  E-mail
                </Button>
              </div>

              <Button variant="secondary" size="sm" asChild className="w-full gap-1.5">
                <Link href={`/os/${order.publicToken}`} target="_blank">
                  <ExternalLinkIcon className="h-3.5 w-3.5" />
                  Visualizar como cliente
                </Link>
              </Button>

              {qrDataUrl ? (
                <div className="flex flex-col items-center rounded-lg border bg-card p-3 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrDataUrl} alt="QR Code da OS" className="h-36 w-36" />
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Mostre ao cliente para abrir o laudo ou avaliar na hora
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Notas Fiscais de Produto (NF-e Modelo 55) */}
          {canManage && (linkedSalesOrders.length > 0 || linkedProductInvoices.length > 0) ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <FileCode2Icon className="h-4 w-4 text-primary" />
                  NF-e de Peças &amp; Comodato
                </CardTitle>
                <CardDescription className="text-xs">
                  Pedidos e remessas gerados por esta OS prontos para SEFAZ (Modelo 55).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                {linkedSalesOrders.map((so) => {
                  const inv = linkedProductInvoices.find(
                    (p) => p.id === so.activeProductInvoiceId || p.salesOrderId === so.id,
                  );
                  const invMeta = inv ? getProductInvoiceStatusMeta(inv.status) : null;
                  const targetIssuer =
                    (so.issuerId && enabledNfeIssuerIds.includes(so.issuerId)
                      ? so.issuerId
                      : enabledNfeIssuerIds[0]) ?? "";

                  return (
                    <div
                      key={so.id}
                      className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          Pedido #{so.orderNumber} ·{" "}
                          {so.operationType === "comodato" ? "Comodato (5908)" : "Venda"}
                        </span>
                        <span className="font-mono font-semibold text-navy">
                          {formatCurrency(so.totalAmount)}
                        </span>
                      </div>

                      {inv && invMeta ? (
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${invMeta.badgeClass}`}
                          >
                            NF-e {inv.number} · {invMeta.label}
                          </span>
                          <div className="flex items-center gap-1">
                            {inv.hasAccessKey ? (
                              <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" asChild>
                                <a
                                  href={`/api/product-invoices/${inv.id}/file?kind=danfe`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  <FileTextIcon className="mr-1 h-3 w-3" />
                                  DANFE
                                </a>
                              </Button>
                            ) : null}
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" asChild>
                              <Link href={`/product-invoices/${inv.id}`}>Abrir</Link>
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 w-full gap-1.5 text-xs"
                          disabled={isPending}
                          onClick={() => {
                            if (!targetIssuer) {
                              setFeedback({
                                kind: "error",
                                text: "Habilite NF-e (Modelo 55) em um emissor antes de emitir.",
                              });
                              return;
                            }
                            setFeedback(null);
                            startTransition(async () => {
                              const res = await emitProductInvoiceFromSalesOrderAction({
                                salesOrderId: so.id,
                                issuerId: targetIssuer,
                                finNfe: 1,
                                indPres: so.operationType === "sale" ? 1 : 0,
                              });
                              if (!res.ok) {
                                setFeedback({ kind: "error", text: res.error });
                                return;
                              }
                              setFeedback({
                                kind: res.status === "authorized" ? "success" : "error",
                                text: res.message,
                              });
                              router.refresh();
                            });
                          }}
                        >
                          <FileCode2Icon className="h-3.5 w-3.5" />
                          Emitir NF-e ({so.operationType === "comodato" ? "Comodato" : "Venda"})
                        </Button>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {/* Cliente & Local */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-navy">
                Cliente &amp; Local
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="font-semibold text-foreground">{client.name}</p>
              {client.phone ? <p className="text-xs text-muted-foreground">{client.phone}</p> : null}
              {contractName ? (
                <p className="rounded bg-sky/30 px-2 py-1 text-xs font-medium text-navy">
                  Contrato: {contractName}
                </p>
              ) : null}
              {address ? (
                <div className="space-y-2 pt-1">
                  <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <MapPinIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{address.label}</span>
                  </p>
                  {address.latitude && address.longitude ? (
                    <Button variant="outline" size="sm" asChild className="w-full gap-1.5">
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${address.latitude},${address.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <NavigationIcon className="h-3.5 w-3.5" />
                        Abrir rota (Maps / Waze)
                      </a>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Técnico Responsável */}
          {canManage ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-semibold text-navy">
                  Técnico Responsável
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <Select
                  value={assignTechId || "none"}
                  onValueChange={(val) => {
                    const nextTech = val === "none" ? "" : val;
                    setAssignTechId(nextTech);
                    startTransition(async () => {
                      await updateServiceOrderScheduleAction({
                        serviceOrderId: order.id,
                        assignedTechnicianId: nextTech || null,
                        scheduledStartAt: order.scheduledStartAt,
                      });
                      router.refresh();
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar técnico" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem técnico</SelectItem>
                    {technicians.map((t) => (
                      <SelectItem key={t.userId} value={t.userId}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>
          ) : null}

          {/* Avaliação CSAT recebida */}
          {order.customerRating ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-sm font-semibold text-navy">
                  <StarIcon className="h-4 w-4 fill-warning text-warning" />
                  Avaliação do Cliente ({order.customerRating}/5)
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                {order.customerFeedback || "Sem comentário adicional."}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
