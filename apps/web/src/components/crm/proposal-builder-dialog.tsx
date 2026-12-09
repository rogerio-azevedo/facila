"use client";

import { useMemo, useState, useTransition } from "react";
import { FileTextIcon, PlusIcon, Trash2Icon } from "lucide-react";

import { createCrmProposalAction } from "@/actions/crm-proposals";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { computeProposalTotals } from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";

export type CatalogProductOption = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  unitPrice: number;
};

export type CatalogServiceOption = {
  id: string;
  code: string;
  name: string;
  unit: string;
  unitPrice: number;
};

type DraftItem = {
  key: string;
  itemKind: "product" | "service" | "custom";
  billingKind: "one_time" | "recurring";
  productId: string | null;
  serviceCatalogId: string | null;
  skuOrCode: string | null;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  billingCycle: "monthly" | "quarterly" | "semiannual" | "annual";
};

type ProposalBuilderDialogProps = {
  opportunityId: string;
  defaultTitle: string;
  defaultValidDays: number;
  defaultTerms: string | null;
  products: CatalogProductOption[];
  services: CatalogServiceOption[];
  onCreated?: (publicUrl: string) => void;
};

export function ProposalBuilderDialog({
  opportunityId,
  defaultTitle,
  defaultValidDays,
  defaultTerms,
  products,
  services,
  onCreated,
}: ProposalBuilderDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState(`Proposta Comercial — ${defaultTitle}`);
  const [validUntil, setValidUntil] = useState(() => {
    const dt = new Date(Date.now() + defaultValidDays * 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 10);
  });
  const [paymentMethod, setPaymentMethod] = useState("boleto");
  const [installmentsCount, setInstallmentsCount] = useState(1);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [paymentTerms, setPaymentTerms] = useState(defaultTerms ?? "");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);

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
      }),
    [items, discountAmount],
  );

  function addProduct(productId: string) {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        itemKind: "product",
        billingKind: "one_time",
        productId: prod.id,
        serviceCatalogId: null,
        skuOrCode: prod.sku,
        description: prod.name,
        unit: prod.unit,
        quantity: 1,
        unitPrice: prod.unitPrice,
        discount: 0,
        billingCycle: "monthly",
      },
    ]);
  }

  function addService(serviceId: string, recurring: boolean) {
    const svc = services.find((s) => s.id === serviceId);
    if (!svc) return;
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        itemKind: "service",
        billingKind: recurring ? "recurring" : "one_time",
        productId: null,
        serviceCatalogId: svc.id,
        skuOrCode: svc.code,
        description: svc.name,
        unit: svc.unit,
        quantity: 1,
        unitPrice: svc.unitPrice,
        discount: 0,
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
        skuOrCode: null,
        description: recurring ? "Plano de manutenção mensal" : "Serviço / item personalizado",
        unit: "UN",
        quantity: 1,
        unitPrice: 0,
        discount: 0,
        billingCycle: "monthly",
      },
    ]);
  }

  function updateItem(key: string, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  function removeItem(key: string) {
    setItems((prev) => prev.filter((item) => item.key !== key));
  }

  function handleSubmit(markAsSent: boolean) {
    setError(null);
    if (items.length === 0) {
      setError("Adicione pelo menos um produto, serviço ou item personalizado.");
      return;
    }

    startTransition(async () => {
      const res = await createCrmProposalAction({
        proposal: {
          opportunityId,
          title,
          validUntil: validUntil || null,
          discountAmount,
          paymentMethod,
          installmentsCount,
          paymentTerms: paymentTerms.trim() || null,
          notes: notes.trim() || null,
        },
        items: items.map((item) => ({
          itemKind: item.itemKind,
          billingKind: item.billingKind,
          productId: item.productId,
          serviceCatalogId: item.serviceCatalogId,
          skuOrCode: item.skuOrCode,
          description: item.description,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discount: item.discount,
          billingCycle: item.billingKind === "recurring" ? item.billingCycle : null,
        })),
        markAsSent,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      setOpen(false);
      setItems([]);
      onCreated?.(res.publicUrl);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1.5">
          <FileTextIcon className="size-4" aria-hidden="true" />
          Nova proposta
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Montar Proposta Comercial</DialogTitle>
          <DialogDescription>
            Puxe itens do catálogo real — gera PDF profissional + Link Mágico com aprovação digital
            e pré-preenche o ERP sem redigitação.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="propTitle">Título da proposta</Label>
              <Input
                id="propTitle"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="propValid">Válida até</Label>
              <Input
                id="propValid"
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
              />
            </div>
          </div>

          {/* Barra de adição rápida de itens do catálogo */}
          <div className="rounded-lg border bg-muted/30 p-3 space-y-2.5">
            <p className="text-xs font-semibold text-foreground">Adicionar itens à proposta</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <Select onValueChange={(v) => addProduct(v)}>
                <SelectTrigger className="bg-card text-xs">
                  <SelectValue placeholder="+ Produto do catálogo" />
                </SelectTrigger>
                <SelectContent>
                  {products.length === 0 ? (
                    <SelectItem value="__none" disabled>
                      Nenhum produto cadastrado
                    </SelectItem>
                  ) : (
                    products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({formatCurrency(p.unitPrice)})
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              <Select onValueChange={(v) => addService(v, false)}>
                <SelectTrigger className="bg-card text-xs">
                  <SelectValue placeholder="+ Serviço avulso" />
                </SelectTrigger>
                <SelectContent>
                  {services.length === 0 ? (
                    <SelectItem value="__none" disabled>
                      Nenhum serviço cadastrado
                    </SelectItem>
                  ) : (
                    services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({formatCurrency(s.unitPrice)})
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>

              <Select onValueChange={(v) => addService(v, true)}>
                <SelectTrigger className="bg-card text-xs">
                  <SelectValue placeholder="+ Serviço recorrente (MRR)" />
                </SelectTrigger>
                <SelectContent>
                  {services.length === 0 ? (
                    <SelectItem value="__none" disabled>
                      Nenhum serviço cadastrado
                    </SelectItem>
                  ) : (
                    services.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} ({formatCurrency(s.unitPrice)}/mês)
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => addCustomItem(false)}
              >
                <PlusIcon className="mr-1 size-3" />
                Item avulso livre
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs"
                onClick={() => addCustomItem(true)}
              >
                <PlusIcon className="mr-1 size-3" />
                Mensalidade / Recorrente livre
              </Button>
            </div>
          </div>

          {/* Lista de itens */}
          {items.length > 0 ? (
            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={item.key}
                  className="grid items-end gap-2 rounded-lg border bg-card p-2.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.billingKind === "recurring"
                            ? "bg-accent text-primary"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {item.billingKind === "recurring" ? "Recorrente" : "Avulso"}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {item.itemKind === "product"
                          ? "Produto"
                          : item.itemKind === "service"
                            ? "Serviço"
                            : "Personalizado"}
                      </span>
                    </div>
                    <Input
                      value={item.description}
                      onChange={(e) => updateItem(item.key, { description: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-[10px] text-muted-foreground">Qtd</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={item.quantity}
                      onChange={(e) =>
                        updateItem(item.key, { quantity: Math.max(0.01, Number(e.target.value)) })
                      }
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-[10px] text-muted-foreground">Preço (R$)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={item.unitPrice}
                      onChange={(e) =>
                        updateItem(item.key, { unitPrice: Math.max(0, Number(e.target.value)) })
                      }
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2 text-right">
                    <p className="text-[10px] text-muted-foreground">Subtotal</p>
                    <p className="font-mono text-xs font-semibold tabular-nums">
                      {formatCurrency(Number(totals.itemTotals[idx] ?? 0))}
                    </p>
                  </div>

                  <div className="sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                      onClick={() => removeItem(item.key)}
                    >
                      <Trash2Icon className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
              Selecione acima produtos ou serviços do catálogo (ou crie um item livre) para montar a
              proposta.
            </div>
          )}

          {/* Condições e Totais */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">Forma de pagamento</Label>
              <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="boleto">Boleto</SelectItem>
                  <SelectItem value="pix">Pix</SelectItem>
                  <SelectItem value="credit_card">Cartão de Crédito</SelectItem>
                  <SelectItem value="transfer">Transferência</SelectItem>
                  <SelectItem value="cash">Dinheiro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Parcelas</Label>
              <Input
                type="number"
                min={1}
                max={60}
                value={installmentsCount}
                onChange={(e) => setInstallmentsCount(Math.max(1, Number(e.target.value)))}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Desconto global (R$)</Label>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(Math.max(0, Number(e.target.value)))}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Condições comerciais</Label>
              <textarea
                rows={2}
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                placeholder="Ex.: 50% na aprovação e 50% na entrega..."
                className="w-full rounded-md border bg-background px-3 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Observações para o cliente</Label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Prazo de instalação, garantia, diferenciais..."
                className="w-full rounded-md border bg-background px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-navy px-4 py-3 text-primary-foreground">
            <div className="flex flex-wrap gap-6 text-sm">
              <div>
                <p className="text-[11px] opacity-75">Total Avulso</p>
                <p className="font-mono text-base font-bold tabular-nums">
                  {formatCurrency(Number(totals.totalOneTimeAmount))}
                </p>
              </div>
              <div>
                <p className="text-[11px] opacity-75">Total Recorrente (MRR)</p>
                <p className="font-mono text-base font-bold text-sky tabular-nums">
                  {formatCurrency(Number(totals.totalMrrAmount))}/mês
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isPending}
                onClick={() => handleSubmit(false)}
              >
                Salvar rascunho
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isPending}
                onClick={() => handleSubmit(true)}
              >
                {isPending ? "Gerando..." : "Gerar & Abrir Link Mágico"}
              </Button>
            </div>
          </div>

          {error ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
