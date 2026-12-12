"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  EyeIcon,
  FileSpreadsheetIcon,
  LockIcon,
  PackageIcon,
  PlusIcon,
  SaveIcon,
  SearchIcon,
  SendIcon,
  Trash2Icon,
  WrenchIcon,
} from "lucide-react";

import {
  createStandaloneCrmProposalAction,
  updateDraftCrmProposalAction,
} from "@/actions/crm-proposals";
import { PageHeader } from "@/components/page-header";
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
import {
  computeInstallmentAmounts,
  computeProposalTotals,
  CRM_PROPOSAL_CYCLE_LABELS,
  CRM_PROPOSAL_PAYMENT_LABELS,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";

export type EditorCatalogProduct = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  unitPrice: number;
  costPrice: number | null;
  availableStock: number;
  warrantyMonths: number;
};

export type EditorCatalogService = {
  id: string;
  code: string;
  name: string;
  unit: string;
  unitPrice: number;
};

export type EditorOpportunityOption = {
  id: string;
  title: string;
  customerName: string;
  accountId: string;
};

export type EditorAccountOption = {
  id: string;
  name: string;
  tradeName: string | null;
};

export type EditorClientOption = {
  id: string;
  name: string;
};

export type EditorInitialProposal = {
  id?: string;
  code?: string;
  opportunityId?: string;
  title: string;
  validUntil: string;
  freightAmount: number;
  discountAmount: number;
  mrrDiscountAmount: number;
  paymentMethod: string;
  installmentsCount: number;
  paymentTerms: string;
  scopeSummary: string;
  deliveryTerms: string;
  warrantyTerms: string;
  notes: string;
  internalNotes: string;
  items: Array<{
    itemKind: "product" | "service" | "custom";
    billingKind: "one_time" | "recurring";
    productId: string | null;
    serviceCatalogId: string | null;
    sectionName: string;
    skuOrCode: string | null;
    description: string;
    detailedDescription: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    unitCostSnapshot: number | null;
    discount: number;
    billingCycle: "monthly" | "quarterly" | "semiannual" | "annual";
  }>;
};

type DraftRow = EditorInitialProposal["items"][number] & {
  key: string;
  discountMode: "brl" | "pct";
  discountInput: number;
};

type ProposalEditorClientProps = {
  mode: "create" | "edit";
  lockedOpportunity?: {
    id: string;
    title: string;
    customerName: string;
  } | null;
  opportunities: EditorOpportunityOption[];
  accounts: EditorAccountOption[];
  clients: EditorClientOption[];
  products: EditorCatalogProduct[];
  services: EditorCatalogService[];
  companyName: string;
  initialData: EditorInitialProposal;
  canViewMargin: boolean;
  fromVisitPrefill?: boolean;
};

export function ProposalEditorClient({
  mode,
  lockedOpportunity,
  opportunities,
  accounts,
  clients,
  products,
  services,
  companyName,
  initialData,
  canViewMargin,
  fromVisitPrefill = false,
}: ProposalEditorClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState(false);

  // Target selector (apenas no modo create sem lockedOpportunity)
  const [targetMode, setTargetMode] = useState<"opportunity" | "account" | "client" | "new_lead">(
    lockedOpportunity
      ? "opportunity"
      : opportunities.length > 0
        ? "opportunity"
        : clients.length > 0
          ? "client"
          : "new_lead",
  );
  const [selectedOpportunityId, setSelectedOpportunityId] = useState(
    lockedOpportunity?.id ?? initialData.opportunityId ?? opportunities[0]?.id ?? "",
  );
  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id ?? "");
  const [selectedClientId, setSelectedClientId] = useState(clients[0]?.id ?? "");
  const [newLeadName, setNewLeadName] = useState("");
  const [newLeadContact, setNewLeadContact] = useState("");
  const [newLeadPhone, setNewLeadPhone] = useState("");
  const [newLeadEmail, setNewLeadEmail] = useState("");

  // Proposal fields
  const [title, setTitle] = useState(initialData.title);
  const [validUntil, setValidUntil] = useState(initialData.validUntil);
  const [freightAmount, setFreightAmount] = useState(initialData.freightAmount);
  const [discountAmount, setDiscountAmount] = useState(initialData.discountAmount);
  const [mrrDiscountAmount, setMrrDiscountAmount] = useState(initialData.mrrDiscountAmount);
  const [paymentMethod, setPaymentMethod] = useState(initialData.paymentMethod);
  const [installmentsCount, setInstallmentsCount] = useState(initialData.installmentsCount);
  const [paymentTerms, setPaymentTerms] = useState(initialData.paymentTerms);
  const [scopeSummary, setScopeSummary] = useState(initialData.scopeSummary);
  const [deliveryTerms, setDeliveryTerms] = useState(initialData.deliveryTerms);
  const [warrantyTerms, setWarrantyTerms] = useState(initialData.warrantyTerms);
  const [notes, setNotes] = useState(initialData.notes);
  const [internalNotes, setInternalNotes] = useState(initialData.internalNotes);

  // Items
  const [items, setItems] = useState<DraftRow[]>(() =>
    initialData.items.map((item, idx) => ({
      ...item,
      key: `init-${idx}-${Math.random()}`,
      discountMode: "brl",
      discountInput: item.discount,
    })),
  );

  // Catalog search
  const [catalogTab, setCatalogTab] = useState<"products" | "services">("products");
  const [catalogSearch, setCatalogSearch] = useState("");

  const filteredProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 12);
    return products
      .filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [products, catalogSearch]);

  const filteredServices = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return services.slice(0, 12);
    return services
      .filter((s) => `${s.name} ${s.code}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [services, catalogSearch]);

  const totals = useMemo(
    () =>
      computeProposalTotals({
        items: items.map((i) => ({
          billingKind: i.billingKind,
          quantity: i.quantity,
          unitPrice: i.unitPrice,
          discount: i.discount,
        })),
        globalDiscount: discountAmount,
        mrrDiscount: mrrDiscountAmount,
        freightAmount,
      }),
    [items, discountAmount, mrrDiscountAmount, freightAmount],
  );

  const installmentPreview = useMemo(() => {
    const total = Number(totals.totalOneTimeAmount);
    if (total <= 0) return null;
    const parts = computeInstallmentAmounts(total, installmentsCount);
    return {
      first: parts[0] ?? total,
      last: parts[parts.length - 1] ?? total,
      count: parts.length,
    };
  }, [totals.totalOneTimeAmount, installmentsCount]);

  // Margem estimada (apenas sobre produtos com custo conhecido)
  const marginInfo = useMemo(() => {
    if (!canViewMargin) return null;
    let revenue = 0;
    let cost = 0;
    let counted = 0;
    items.forEach((item, idx) => {
      if (item.itemKind === "product" && item.unitCostSnapshot !== null) {
        revenue += Number(totals.itemTotals[idx] ?? 0);
        cost += item.quantity * item.unitCostSnapshot;
        counted += 1;
      }
    });
    if (counted === 0 || revenue <= 0) return null;
    const profit = revenue - cost;
    const pct = Math.round((profit / revenue) * 100);
    return { revenue, cost, profit, pct, counted };
  }, [canViewMargin, items, totals.itemTotals]);

  const previewCustomerName = useMemo(() => {
    if (lockedOpportunity) return lockedOpportunity.customerName;
    if (targetMode === "opportunity") {
      return opportunities.find((o) => o.id === selectedOpportunityId)?.customerName ?? "Cliente";
    }
    if (targetMode === "account") {
      const a = accounts.find((x) => x.id === selectedAccountId);
      return a?.tradeName || a?.name || "Cliente";
    }
    if (targetMode === "client") {
      return clients.find((c) => c.id === selectedClientId)?.name ?? "Cliente";
    }
    return newLeadName.trim() || "Novo Cliente";
  }, [
    lockedOpportunity,
    targetMode,
    opportunities,
    selectedOpportunityId,
    accounts,
    selectedAccountId,
    clients,
    selectedClientId,
    newLeadName,
  ]);

  function recomputeRowDiscount(row: DraftRow): DraftRow {
    const gross = row.quantity * row.unitPrice;
    const resolvedDiscount =
      row.discountMode === "pct"
        ? Number(((gross * Math.min(100, Math.max(0, row.discountInput))) / 100).toFixed(2))
        : Math.max(0, row.discountInput);
    return { ...row, discount: resolvedDiscount };
  }

  function addProduct(prod: EditorCatalogProduct) {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        itemKind: "product",
        billingKind: "one_time",
        productId: prod.id,
        serviceCatalogId: null,
        sectionName: "",
        skuOrCode: prod.sku,
        description: prod.name,
        detailedDescription: "",
        unit: prod.unit,
        quantity: 1,
        unitPrice: prod.unitPrice,
        unitCostSnapshot: prod.costPrice,
        discount: 0,
        discountMode: "brl",
        discountInput: 0,
        billingCycle: "monthly",
      },
    ]);
  }

  function addService(svc: EditorCatalogService, recurring: boolean) {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        itemKind: "service",
        billingKind: recurring ? "recurring" : "one_time",
        productId: null,
        serviceCatalogId: svc.id,
        sectionName: "",
        skuOrCode: svc.code,
        description: svc.name,
        detailedDescription: "",
        unit: svc.unit,
        quantity: 1,
        unitPrice: svc.unitPrice,
        unitCostSnapshot: null,
        discount: 0,
        discountMode: "brl",
        discountInput: 0,
        billingCycle: "monthly",
      },
    ]);
  }

  function addCustomItem(recurring: boolean) {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        itemKind: "custom",
        billingKind: recurring ? "recurring" : "one_time",
        productId: null,
        serviceCatalogId: null,
        sectionName: "",
        skuOrCode: null,
        description: recurring ? "Plano de suporte / manutenção mensal" : "Serviço / item sob medida",
        detailedDescription: "",
        unit: "UN",
        quantity: 1,
        unitPrice: 0,
        unitCostSnapshot: null,
        discount: 0,
        discountMode: "brl",
        discountInput: 0,
        billingCycle: "monthly",
      },
    ]);
  }

  function updateRow(key: string, patch: Partial<DraftRow>) {
    setItems((prev) =>
      prev.map((row) => (row.key === key ? recomputeRowDiscount({ ...row, ...patch }) : row)),
    );
  }

  function moveRow(idx: number, direction: -1 | 1) {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved!);
      return next;
    });
  }

  function removeRow(key: string) {
    setItems((prev) => prev.filter((row) => row.key !== key));
  }

  function handleSave(openSendAfter: boolean) {
    setError(null);
    if (!title.trim()) {
      setError("Informe um título para a proposta / orçamento.");
      return;
    }
    if (items.length === 0) {
      setError("Adicione pelo menos um produto, serviço ou item personalizado.");
      return;
    }

    const proposalPayload = {
      title: title.trim(),
      validUntil: validUntil || null,
      freightAmount,
      discountAmount,
      mrrDiscountAmount,
      paymentMethod,
      installmentsCount,
      paymentTerms: paymentTerms.trim() || null,
      scopeSummary: scopeSummary.trim() || null,
      deliveryTerms: deliveryTerms.trim() || null,
      warrantyTerms: warrantyTerms.trim() || null,
      notes: notes.trim() || null,
      internalNotes: internalNotes.trim() || null,
    };

    const itemsPayload = items.map((item) => ({
      itemKind: item.itemKind,
      billingKind: item.billingKind,
      productId: item.productId,
      serviceCatalogId: item.serviceCatalogId,
      sectionName: item.sectionName.trim() || null,
      skuOrCode: item.skuOrCode,
      description: item.description.trim(),
      detailedDescription: item.detailedDescription.trim() || null,
      unit: item.unit.trim() || "UN",
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      unitCostSnapshot: item.unitCostSnapshot,
      discount: item.discount,
      billingCycle: item.billingKind === "recurring" ? item.billingCycle : null,
    }));

    startTransition(async () => {
      if (mode === "edit" && initialData.id) {
        const res = await updateDraftCrmProposalAction({
          proposalId: initialData.id,
          proposal: proposalPayload,
          items: itemsPayload,
          markAsSent: false,
        });
        if (!res.success) {
          setError(res.error);
          return;
        }
        router.push(
          openSendAfter
            ? `/crm/proposals/${res.proposal.id}?openSend=1`
            : `/crm/proposals/${res.proposal.id}`,
        );
        return;
      }

      const target = lockedOpportunity
        ? ({ mode: "opportunity", opportunityId: lockedOpportunity.id } as const)
        : targetMode === "opportunity"
          ? ({ mode: "opportunity", opportunityId: selectedOpportunityId } as const)
          : targetMode === "account"
            ? ({ mode: "account", accountId: selectedAccountId, opportunityTitle: title.trim() } as const)
            : targetMode === "client"
              ? ({ mode: "client", clientId: selectedClientId, opportunityTitle: title.trim() } as const)
              : ({
                  mode: "new_lead",
                  leadName: newLeadName.trim(),
                  contactName: newLeadContact.trim() || null,
                  phone: newLeadPhone.trim() || null,
                  email: newLeadEmail.trim() || null,
                  opportunityTitle: title.trim(),
                } as const);

      if (target.mode === "opportunity" && !target.opportunityId) {
        setError("Selecione uma negociação ou escolha criar para um cliente/lead.");
        return;
      }
      if (target.mode === "account" && !target.accountId) {
        setError("Selecione um lead / conta.");
        return;
      }
      if (target.mode === "client" && !target.clientId) {
        setError("Selecione um cliente do ERP.");
        return;
      }
      if (target.mode === "new_lead" && target.leadName.length < 2) {
        setError("Informe o nome do novo lead / cliente.");
        return;
      }

      const res = await createStandaloneCrmProposalAction({
        target,
        proposal: proposalPayload,
        items: itemsPayload,
        markAsSent: false,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      router.push(
        openSendAfter
          ? `/crm/proposals/${res.proposal.id}?openSend=1`
          : `/crm/proposals/${res.proposal.id}`,
      );
    });
  }

  const oneTimePreviewItems = items.filter((i) => i.billingKind === "one_time");
  const recurringPreviewItems = items.filter((i) => i.billingKind === "recurring");

  return (
    <div className="space-y-4">
      <PageHeader
        title={
          mode === "edit"
            ? `Editar Rascunho · ${initialData.code ?? ""}`
            : "Nova Proposta / Orçamento"
        }
        description={
          lockedOpportunity
            ? `${lockedOpportunity.customerName} · ${lockedOpportunity.title}`
            : "Monte itens do catálogo, adicione o levantamento da visita e envie com aprovação digital."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link
                href={
                  mode === "edit" && initialData.id
                    ? `/crm/proposals/${initialData.id}`
                    : lockedOpportunity
                      ? `/crm/opportunities/${lockedOpportunity.id}`
                      : "/crm/proposals"
                }
              >
                <ArrowLeftIcon className="mr-1.5 size-4" />
                Voltar
              </Link>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={previewMode ? "default" : "outline"}
              className="gap-1.5"
              onClick={() => setPreviewMode((prev) => !prev)}
            >
              <EyeIcon className="size-4" />
              {previewMode ? "Voltar ao Editor" : "Prévia do Cliente"}
            </Button>
          </div>
        }
      />

      {fromVisitPrefill ? (
        <div className="rounded-lg border border-primary/30 bg-accent/35 px-4 py-2.5 text-xs text-foreground">
          <strong>Levantamento da visita importado:</strong> as anotações da última visita realizada
          já foram pré-preenchidas no campo <em>Diagnóstico / Levantamento da Visita</em> abaixo.
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-medium text-destructive">
          {error}
        </div>
      ) : null}

      {previewMode ? (
        /* ================= PRÉVIA AO VIVO COMO O CLIENTE VERÁ ================= */
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="rounded-xl bg-navy p-6 text-primary-foreground shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-sky">
                  Prévia — Proposta / Orçamento
                </p>
                <h2 className="mt-1 text-xl font-bold">{companyName}</h2>
              </div>
              <div className="text-right">
                <span className="inline-block rounded-md bg-primary-foreground/15 px-3 py-1 font-mono text-xs font-semibold">
                  {initialData.code || "PRÉVIA"}
                </span>
                {validUntil ? (
                  <p className="mt-1.5 text-xs text-sky">
                    Validade: {validUntil.split("-").reverse().join("/")}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg text-navy">{title || "Sem título"}</CardTitle>
              <CardDescription>
                Preparada para <strong className="text-foreground">{previewCustomerName}</strong>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {scopeSummary.trim() ? (
                <div className="rounded-lg border bg-accent/25 p-3.5 text-xs">
                  <p className="font-bold uppercase tracking-wide text-navy">
                    Diagnóstico / Levantamento Técnico
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap text-foreground">{scopeSummary}</p>
                </div>
              ) : null}

              {oneTimePreviewItems.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">
                    Produtos &amp; Serviços Avulsos
                  </p>
                  <div className="divide-y rounded-lg border">
                    {oneTimePreviewItems.map((item) => {
                      const rowIdx = items.findIndex((x) => x.key === item.key);
                      return (
                        <div key={item.key} className="flex items-start justify-between gap-3 p-3 text-xs">
                          <div>
                            {item.sectionName ? (
                              <span className="mb-0.5 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                {item.sectionName}
                              </span>
                            ) : null}
                            <p className="font-semibold text-foreground">{item.description}</p>
                            {item.detailedDescription ? (
                              <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                                {item.detailedDescription}
                              </p>
                            ) : null}
                            <p className="mt-0.5 text-muted-foreground">
                              {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)}
                              {item.discount > 0
                                ? ` (desc. -${formatCurrency(item.discount)})`
                                : ""}
                            </p>
                          </div>
                          <span className="font-mono font-bold tabular-nums">
                            {formatCurrency(Number(totals.itemTotals[rowIdx] ?? 0))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {recurringPreviewItems.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-primary">
                    Serviços Recorrentes (Mensalidade / Contrato)
                  </p>
                  <div className="divide-y rounded-lg border">
                    {recurringPreviewItems.map((item) => {
                      const rowIdx = items.findIndex((x) => x.key === item.key);
                      return (
                        <div key={item.key} className="flex items-start justify-between gap-3 p-3 text-xs">
                          <div>
                            <p className="font-semibold text-foreground">{item.description}</p>
                            {item.detailedDescription ? (
                              <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">
                                {item.detailedDescription}
                              </p>
                            ) : null}
                            <p className="mt-0.5 text-muted-foreground">
                              {item.quantity} {item.unit} × {formatCurrency(item.unitPrice)} ·{" "}
                              {CRM_PROPOSAL_CYCLE_LABELS[item.billingCycle] ?? item.billingCycle}
                            </p>
                          </div>
                          <span className="font-mono font-bold text-primary tabular-nums">
                            {formatCurrency(Number(totals.itemTotals[rowIdx] ?? 0))}/mês
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="space-y-1.5 rounded-lg bg-muted/40 p-4 text-xs">
                {Number(totals.freightAmount) > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Frete / Deslocamento</span>
                    <span className="font-mono">{formatCurrency(Number(totals.freightAmount))}</span>
                  </div>
                ) : null}
                {Number(totals.discountAmount) > 0 ? (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Desconto comercial</span>
                    <span className="font-mono">
                      -{formatCurrency(Number(totals.discountAmount))}
                    </span>
                  </div>
                ) : null}
                {Number(totals.totalOneTimeAmount) > 0 ? (
                  <div className="flex justify-between text-base font-bold text-foreground">
                    <span>Investimento Avulso</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(Number(totals.totalOneTimeAmount))}
                    </span>
                  </div>
                ) : null}
                {Number(totals.totalMrrAmount) > 0 ? (
                  <div className="flex justify-between text-base font-bold text-primary">
                    <span>Investimento Recorrente</span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(Number(totals.totalMrrAmount))}/mês
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1.5 border-t pt-3 text-xs text-muted-foreground">
                <p>
                  <strong className="text-foreground">Pagamento:</strong>{" "}
                  {CRM_PROPOSAL_PAYMENT_LABELS[paymentMethod] ?? paymentMethod} (
                  {installmentsCount}x
                  {installmentPreview && installmentsCount > 1
                    ? ` de ${formatCurrency(installmentPreview.first)}`
                    : ""}
                  )
                </p>
                {deliveryTerms ? (
                  <p>
                    <strong className="text-foreground">Prazo de entrega / execução:</strong>{" "}
                    {deliveryTerms}
                  </p>
                ) : null}
                {warrantyTerms ? (
                  <p>
                    <strong className="text-foreground">Garantia:</strong> {warrantyTerms}
                  </p>
                ) : null}
                {paymentTerms ? <p className="whitespace-pre-wrap">{paymentTerms}</p> : null}
                {notes ? <p className="whitespace-pre-wrap border-t pt-2">{notes}</p> : null}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        /* ================= EDITOR COMPLETO ================= */
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Coluna Esquerda (8 cols): Destino + Cabeçalho + Escopo + Catálogo + Itens + Condições */}
          <div className="space-y-4 lg:col-span-8">
            {/* 1. Vínculo com Cliente / Negociação (quando criando livremente) */}
            {mode === "create" && !lockedOpportunity ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-navy">Para quem é este orçamento?</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1 sm:grid-cols-4">
                    {[
                      { id: "opportunity", label: "Negociação CRM" },
                      { id: "account", label: "Lead / Conta" },
                      { id: "client", label: "Cliente ERP" },
                      { id: "new_lead", label: "Novo Lead" },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setTargetMode(
                            opt.id as "opportunity" | "account" | "client" | "new_lead",
                          )
                        }
                        className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                          targetMode === opt.id
                            ? "bg-card text-navy shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {targetMode === "opportunity" ? (
                    <div className="space-y-1">
                      <Label className="text-xs">Negociação aberta no CRM</Label>
                      <Select value={selectedOpportunityId} onValueChange={setSelectedOpportunityId}>
                        <SelectTrigger className="text-xs">
                          <SelectValue placeholder="Selecione uma negociação..." />
                        </SelectTrigger>
                        <SelectContent>
                          {opportunities.length === 0 ? (
                            <SelectItem value="__none" disabled>
                              Nenhuma negociação aberta — use outra aba acima
                            </SelectItem>
                          ) : (
                            opportunities.map((o) => (
                              <SelectItem key={o.id} value={o.id}>
                                {o.customerName} — {o.title}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : targetMode === "account" ? (
                    <div className="space-y-1">
                      <Label className="text-xs">Lead / Conta comercial</Label>
                      <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
                        <SelectTrigger className="text-xs">
                          <SelectValue placeholder="Selecione um lead/conta..." />
                        </SelectTrigger>
                        <SelectContent>
                          {accounts.map((a) => (
                            <SelectItem key={a.id} value={a.id}>
                              {a.tradeName || a.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : targetMode === "client" ? (
                    <div className="space-y-1">
                      <Label className="text-xs">Cliente já cadastrado no ERP</Label>
                      <Select value={selectedClientId} onValueChange={setSelectedClientId}>
                        <SelectTrigger className="text-xs">
                          <SelectValue placeholder="Selecione um cliente..." />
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
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label className="text-xs">Nome / Empresa do Lead *</Label>
                        <Input
                          value={newLeadName}
                          onChange={(e) => setNewLeadName(e.target.value)}
                          placeholder="Ex.: Mercado Central Ltda"
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Contato decisor</Label>
                        <Input
                          value={newLeadContact}
                          onChange={(e) => setNewLeadContact(e.target.value)}
                          placeholder="Ex.: Carlos (Comprador)"
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">WhatsApp / Telefone</Label>
                        <Input
                          value={newLeadPhone}
                          onChange={(e) => setNewLeadPhone(e.target.value)}
                          placeholder="(11) 99999-9999"
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">E-mail</Label>
                        <Input
                          type="email"
                          value={newLeadEmail}
                          onChange={(e) => setNewLeadEmail(e.target.value)}
                          placeholder="contato@empresa.com.br"
                          className="h-8 text-xs"
                        />
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ) : null}

            {/* 2. Identificação & Escopo da Visita */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">Dados Gerais &amp; Levantamento</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="edTitle" className="text-xs">
                      Título da proposta / orçamento *
                    </Label>
                    <Input
                      id="edTitle"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Ex.: Fornecimento e instalação de sistema CFTV"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="edValidUntil" className="text-xs">
                      Validade
                    </Label>
                    <Input
                      id="edValidUntil"
                      type="date"
                      value={validUntil}
                      onChange={(e) => setValidUntil(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="edScope" className="text-xs">
                    Diagnóstico / Levantamento da Visita (visível ao cliente)
                  </Label>
                  <textarea
                    id="edScope"
                    rows={3}
                    value={scopeSummary}
                    onChange={(e) => setScopeSummary(e.target.value)}
                    placeholder="Descreva o que foi levantado in loco na visita técnica e o escopo proposto..."
                    className="w-full rounded-md border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </CardContent>
            </Card>

            {/* 3. Seletor Pesquisável de Catálogo + Itens */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm text-navy">
                  <span>Itens do Orçamento ({items.length})</span>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => addCustomItem(false)}
                    >
                      <PlusIcon className="mr-1 size-3" />
                      Item Avulso Livre
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => addCustomItem(true)}
                    >
                      <PlusIcon className="mr-1 size-3" />
                      Recorrente Livre
                    </Button>
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Painel de busca no catálogo */}
                <div className="space-y-2.5 rounded-lg border bg-muted/25 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-md border bg-card p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setCatalogTab("products")}
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                          catalogTab === "products"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <PackageIcon className="size-3.5" />
                        Produtos ({products.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatalogTab("services")}
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                          catalogTab === "services"
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <WrenchIcon className="size-3.5" />
                        Serviços ({services.length})
                      </button>
                    </div>

                    <div className="relative flex-1 min-w-48">
                      <SearchIcon className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
                      <Input
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                        placeholder={
                          catalogTab === "products"
                            ? "Buscar produto por nome ou SKU..."
                            : "Buscar serviço por nome ou código..."
                        }
                        className="h-8 bg-card pl-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="max-h-44 overflow-y-auto divide-y rounded-md border bg-card">
                    {catalogTab === "products" ? (
                      filteredProducts.length === 0 ? (
                        <p className="p-3 text-center text-xs text-muted-foreground">
                          Nenhum produto encontrado.
                        </p>
                      ) : (
                        filteredProducts.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/30"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">
                                {p.name}{" "}
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  ({p.sku})
                                </span>
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {formatCurrency(p.unitPrice)} / {p.unit} ·{" "}
                                <span
                                  className={
                                    p.availableStock > 0 ? "text-success" : "text-warning"
                                  }
                                >
                                  Estoque: {p.availableStock} {p.unit}
                                </span>
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 shrink-0 px-2 text-xs"
                              onClick={() => addProduct(p)}
                            >
                              <PlusIcon className="mr-1 size-3" />
                              Adicionar
                            </Button>
                          </div>
                        ))
                      )
                    ) : filteredServices.length === 0 ? (
                      <p className="p-3 text-center text-xs text-muted-foreground">
                        Nenhum serviço encontrado.
                      </p>
                    ) : (
                      filteredServices.map((s) => (
                        <div
                          key={s.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-muted/30"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {s.name}{" "}
                              <span className="font-mono text-[11px] text-muted-foreground">
                                ({s.code})
                              </span>
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatCurrency(s.unitPrice)} / {s.unit}
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => addService(s, false)}
                            >
                              + Avulso
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 border-primary/40 px-2 text-[11px] text-primary"
                              onClick={() => addService(s, true)}
                            >
                              + Recorrente
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Lista de itens adicionados */}
                {items.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-8 text-center text-xs text-muted-foreground">
                    <FileSpreadsheetIcon className="mx-auto mb-2 size-7 opacity-40" />
                    Adicione produtos ou serviços acima para compor o orçamento.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item, idx) => (
                      <div
                        key={item.key}
                        className="space-y-2 rounded-lg border bg-card p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-muted-foreground">
                              #{idx + 1}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                item.billingKind === "recurring"
                                  ? "bg-accent text-primary"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {item.billingKind === "recurring" ? "Recorrente (MRR)" : "Avulso"}
                            </span>
                            <span className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {item.itemKind === "product"
                                ? "Produto"
                                : item.itemKind === "service"
                                  ? "Serviço"
                                  : "Livre"}
                            </span>
                            {item.skuOrCode ? (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                {item.skuOrCode}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-1">
                            <Input
                              value={item.sectionName}
                              onChange={(e) => updateRow(item.key, { sectionName: e.target.value })}
                              placeholder="Seção/Grupo (opcional)"
                              className="h-6 w-36 text-[11px]"
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0"
                              disabled={idx === 0}
                              onClick={() => moveRow(idx, -1)}
                              title="Subir"
                            >
                              <ArrowUpIcon className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0"
                              disabled={idx === items.length - 1}
                              onClick={() => moveRow(idx, 1)}
                              title="Descer"
                            >
                              <ArrowDownIcon className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                              onClick={() => removeRow(item.key)}
                              title="Remover"
                            >
                              <Trash2Icon className="size-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-12">
                          <div className="space-y-1 sm:col-span-5">
                            <Label className="text-[10px] text-muted-foreground">Descrição *</Label>
                            <Input
                              value={item.description}
                              onChange={(e) => updateRow(item.key, { description: e.target.value })}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-1">
                            <Label className="text-[10px] text-muted-foreground">Un.</Label>
                            <Input
                              value={item.unit}
                              onChange={(e) => updateRow(item.key, { unit: e.target.value })}
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <Label className="text-[10px] text-muted-foreground">Qtd</Label>
                            <Input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={item.quantity}
                              onChange={(e) =>
                                updateRow(item.key, {
                                  quantity: Math.max(0.01, Number(e.target.value) || 0.01),
                                })
                              }
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <Label className="text-[10px] text-muted-foreground">Unit. (R$)</Label>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.unitPrice}
                              onChange={(e) =>
                                updateRow(item.key, {
                                  unitPrice: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-8 text-xs"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <div className="flex items-center justify-between">
                              <Label className="text-[10px] text-muted-foreground">Desc.</Label>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(item.key, {
                                    discountMode: item.discountMode === "brl" ? "pct" : "brl",
                                    discountInput: 0,
                                  })
                                }
                                className="text-[10px] font-semibold text-primary hover:underline"
                              >
                                {item.discountMode === "brl" ? "R$" : "%"}
                              </button>
                            </div>
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.discountInput}
                              onChange={(e) =>
                                updateRow(item.key, {
                                  discountInput: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <Input
                            value={item.detailedDescription}
                            onChange={(e) =>
                              updateRow(item.key, { detailedDescription: e.target.value })
                            }
                            placeholder="Especificação técnica / detalhes do item (opcional)"
                            className="h-7 flex-1 text-[11px]"
                          />
                          {item.billingKind === "recurring" ? (
                            <Select
                              value={item.billingCycle}
                              onValueChange={(v) =>
                                updateRow(item.key, {
                                  billingCycle: v as
                                    | "monthly"
                                    | "quarterly"
                                    | "semiannual"
                                    | "annual",
                                })
                              }
                            >
                              <SelectTrigger className="h-7 w-28 text-[11px]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {Object.entries(CRM_PROPOSAL_CYCLE_LABELS).map(([k, lbl]) => (
                                  <SelectItem key={k} value={k}>
                                    {lbl}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : null}
                          <div className="text-right">
                            <span className="text-[10px] text-muted-foreground">Subtotal: </span>
                            <span className="font-mono text-xs font-bold tabular-nums text-navy">
                              {formatCurrency(Number(totals.itemTotals[idx] ?? 0))}
                              {item.billingKind === "recurring" ? "/mês" : ""}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* 4. Condições Comerciais, Prazos & Notas Internas */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">
                  Condições Comerciais, Prazos &amp; Observações
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Prazo de entrega / execução</Label>
                    <Input
                      value={deliveryTerms}
                      onChange={(e) => setDeliveryTerms(e.target.value)}
                      placeholder="Ex.: Até 5 dias úteis após aprovação"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Garantia</Label>
                    <Input
                      value={warrantyTerms}
                      onChange={(e) => setWarrantyTerms(e.target.value)}
                      placeholder="Ex.: 12 meses equipamentos / 90 dias serviços"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Condições comerciais / pagamento</Label>
                    <textarea
                      rows={3}
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="Ex.: 50% na aprovação e 50% na entrega..."
                      className="w-full rounded-md border bg-background px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Observações para o cliente</Label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Diferenciais, itens não inclusos, pré-requisitos..."
                      className="w-full rounded-md border bg-background px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1 rounded-lg border border-dashed bg-muted/20 p-3">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <LockIcon className="size-3.5" />
                    Notas internas da equipe (nunca exibidas ao cliente nem no PDF)
                  </Label>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    placeholder="Ex.: Margem negociada com diretoria, detalhe para equipe técnica..."
                    className="w-full rounded-md border bg-card px-3 py-1.5 text-xs"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Coluna Direita (4 cols): Resumo Financeiro Sticky + Pagamento + Ações */}
          <div className="space-y-4 lg:col-span-4">
            <Card className="lg:sticky lg:top-20">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-navy">Resumo Financeiro</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Forma de pagamento</Label>
                    <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                      <SelectTrigger className="h-8 text-xs">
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
                  <div className="space-y-1">
                    <Label className="text-xs">Parcelas (avulso)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={installmentsCount}
                      onChange={(e) => setInstallmentsCount(Math.max(1, Number(e.target.value) || 1))}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Frete / Desloc. (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={freightAmount}
                      onChange={(e) => setFreightAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Desconto Avulso (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>

                {Number(totals.mrrSubtotal) > 0 ? (
                  <div className="space-y-1">
                    <Label className="text-xs">Desconto Recorrente / MRR (R$/mês)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min={0}
                      value={mrrDiscountAmount}
                      onChange={(e) =>
                        setMrrDiscountAmount(Math.max(0, Number(e.target.value) || 0))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                ) : null}

                {/* Totais */}
                <div className="space-y-2 rounded-lg bg-navy p-4 text-primary-foreground">
                  <div className="flex justify-between text-xs opacity-80">
                    <span>Subtotal avulso</span>
                    <span className="font-mono">{formatCurrency(Number(totals.oneTimeSubtotal))}</span>
                  </div>
                  {Number(totals.freightAmount) > 0 ? (
                    <div className="flex justify-between text-xs opacity-80">
                      <span>(+) Frete / Desloc.</span>
                      <span className="font-mono">{formatCurrency(Number(totals.freightAmount))}</span>
                    </div>
                  ) : null}
                  {Number(totals.oneTimeDiscountAmount) > 0 ? (
                    <div className="flex justify-between text-xs text-sky">
                      <span>(-) Desconto avulso</span>
                      <span className="font-mono">
                        -{formatCurrency(Number(totals.oneTimeDiscountAmount))}
                      </span>
                    </div>
                  ) : null}

                  <div className="border-t border-primary-foreground/20 pt-2">
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-medium opacity-90">Total Avulso</span>
                      <span className="font-mono text-lg font-bold tabular-nums">
                        {formatCurrency(Number(totals.totalOneTimeAmount))}
                      </span>
                    </div>
                    {installmentPreview && installmentsCount > 1 ? (
                      <p className="text-right text-[11px] text-sky">
                        {installmentPreview.count}x de {formatCurrency(installmentPreview.first)}
                      </p>
                    ) : null}
                  </div>

                  {Number(totals.totalMrrAmount) > 0 ? (
                    <div className="border-t border-primary-foreground/20 pt-2">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xs font-medium opacity-90">Recorrente (MRR)</span>
                        <span className="font-mono text-lg font-bold text-sky tabular-nums">
                          {formatCurrency(Number(totals.totalMrrAmount))}/mês
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Indicador Interno de Margem */}
                {marginInfo ? (
                  <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
                    <p className="font-semibold text-navy">
                      Margem estimada (produtos · uso interno)
                    </p>
                    <div className="flex justify-between text-muted-foreground">
                      <span>Custo estimado ({marginInfo.counted} item/ns)</span>
                      <span className="font-mono">{formatCurrency(marginInfo.cost)}</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>Lucro bruto</span>
                      <span
                        className={`font-mono ${
                          marginInfo.pct >= 25
                            ? "text-success"
                            : marginInfo.pct >= 10
                              ? "text-warning"
                              : "text-destructive"
                        }`}
                      >
                        {formatCurrency(marginInfo.profit)} ({marginInfo.pct}%)
                      </span>
                    </div>
                  </div>
                ) : null}

                {/* Botões de Salvar */}
                <div className="space-y-2 pt-1">
                  <Button
                    type="button"
                    className="w-full gap-1.5"
                    disabled={isPending}
                    onClick={() => handleSave(true)}
                  >
                    <SendIcon className="size-4" />
                    {isPending ? "Salvando..." : "Salvar & Enviar ao Cliente"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full gap-1.5"
                    disabled={isPending}
                    onClick={() => handleSave(false)}
                  >
                    <SaveIcon className="size-4" />
                    {mode === "edit" ? "Salvar Alterações no Rascunho" : "Salvar como Rascunho"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
