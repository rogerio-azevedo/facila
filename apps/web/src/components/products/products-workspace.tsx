"use client";

import {
  AlertTriangleIcon,
  BarcodeIcon,
  BoxesIcon,
  PackageIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  archiveProductAction,
  createProductAction,
  updateProductAction,
} from "@/actions/products";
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
import {
  productOriginLabels,
  productStatusLabels,
  type ProductFormState,
  type ProductListQuery,
} from "@/schemas/products";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { ProductListItem } from "@/server/dal/products";

type ProductsWorkspaceProps = {
  products: ProductListItem[];
  total: number;
  query: ProductListQuery;
  stockByProductId: Record<string, number>;
  incomeCategories: FinancialCategoryOption[];
};

type ProductFormValues = {
  sku: string;
  name: string;
  description: string;
  brand: string;
  modelName: string;
  gtin: string;
  unit: string;
  unitPrice: string;
  costPrice: string;
  tracksSerialNumber: boolean;
  warrantyMonths: string;
  minStockQty: string;
  initialStockQty: string;
  ncm: string;
  cest: string;
  origin: string;
  cfopInternal: string;
  cfopInterstate: string;
  csosn: string;
  icmsCst: string;
  defaultCategoryId: string;
  status: "active" | "inactive";
};

const EMPTY_FORM: ProductFormValues = {
  sku: "",
  name: "",
  description: "",
  brand: "",
  modelName: "",
  gtin: "",
  unit: "UN",
  unitPrice: "0",
  costPrice: "0",
  tracksSerialNumber: false,
  warrantyMonths: "0",
  minStockQty: "0",
  initialStockQty: "",
  ncm: "",
  cest: "",
  origin: "0",
  cfopInternal: "5102",
  cfopInterstate: "6102",
  csosn: "102",
  icmsCst: "",
  defaultCategoryId: "",
  status: "active",
};

export function ProductsWorkspace({
  products,
  total,
  query,
  stockByProductId,
  incomeCategories,
}: ProductsWorkspaceProps) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(query.q);
  const [statusFilter, setStatusFilter] = useState(query.status);
  const [serialFilter, setSerialFilter] = useState(query.tracksSerial);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<ProductFormValues>(EMPTY_FORM);
  const [formState, setFormState] = useState<ProductFormState>({});
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const trackedSerialCount = products.filter((p) => p.tracksSerialNumber).length;
  const lowStockCount = products.filter((p) => {
    const min = Number(p.minStockQty);
    const current = stockByProductId[p.id] ?? 0;
    return min > 0 && current < min;
  }).length;
  const totalUnits = Object.values(stockByProductId).reduce((acc, v) => acc + v, 0);

  function applyFilters(nextQ: string, nextStatus: string, nextSerial: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextStatus !== "all") params.set("status", nextStatus);
    if (nextSerial !== "all") params.set("tracksSerial", nextSerial);
    const qs = params.toString();
    router.push(qs ? `/products?${qs}` : "/products");
  }

  function openCreate() {
    setEditingId(null);
    setValues(EMPTY_FORM);
    setFormState({});
    setDialogOpen(true);
  }

  function openEdit(item: ProductListItem) {
    setEditingId(item.id);
    setValues({
      sku: item.sku,
      name: item.name,
      description: item.description ?? "",
      brand: item.brand ?? "",
      modelName: item.modelName ?? "",
      gtin: item.gtin ?? "",
      unit: item.unit,
      unitPrice: String(Number(item.unitPrice)),
      costPrice: item.costPrice !== null ? String(Number(item.costPrice)) : "0",
      tracksSerialNumber: item.tracksSerialNumber,
      warrantyMonths: String(item.warrantyMonths),
      minStockQty: String(Number(item.minStockQty)),
      initialStockQty: "",
      ncm: item.ncm ?? "",
      cest: item.cest ?? "",
      origin: String(item.origin),
      cfopInternal: item.cfopInternal ?? "",
      cfopInterstate: item.cfopInterstate ?? "",
      csosn: item.csosn ?? "",
      icmsCst: item.icmsCst ?? "",
      defaultCategoryId: item.defaultCategoryId ?? "",
      status: item.status,
    });
    setFormState({});
    setDialogOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const payload = {
        ...values,
        unitPrice: Number(values.unitPrice || 0),
        costPrice: Number(values.costPrice || 0),
        warrantyMonths: Number(values.warrantyMonths || 0),
        minStockQty: Number(values.minStockQty || 0),
        initialStockQty: editingId ? 0 : Number(values.initialStockQty || 0),
        origin: Number(values.origin || 0),
      };

      const res = editingId
        ? await updateProductAction(editingId, payload)
        : await createProductAction(payload);

      setFormState(res);
      if (res.success) {
        setDialogOpen(false);
        setFeedback({
          kind: "success",
          text: editingId ? "Produto atualizado com sucesso." : "Produto cadastrado com sucesso.",
        });
        router.refresh();
      }
    });
  }

  function handleArchive(item: ProductListItem) {
    if (!confirm(`Deseja arquivar o produto "${item.name}" (${item.sku})?`)) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await archiveProductAction(item.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: "Produto arquivado." });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Produtos"
        description="Cadastre os itens para venda com preço, estoque e perfil fiscal pronto para NF-e."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild className="gap-2">
              <Link href="/inventory">
                <BoxesIcon className="h-4 w-4" />
                Ver estoque
              </Link>
            </Button>
            <Button onClick={openCreate} className="gap-2">
              <PlusIcon className="h-4 w-4" />
              Novo produto
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Total no catálogo</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Com rastreio de Serial/IMEI</p>
            <p className="mt-1 text-2xl font-bold text-primary">{trackedSerialCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Unidades em estoque</p>
            <p className="mt-1 text-2xl font-bold text-foreground">
              {totalUnits.toLocaleString("pt-BR")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Abaixo do mínimo</p>
            <p
              className={`mt-1 text-2xl font-bold ${
                lowStockCount > 0 ? "text-warning" : "text-foreground"
              }`}
            >
              {lowStockCount}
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
              applyFilters(searchText, statusFilter, serialFilter);
            }}
            className="flex flex-col gap-3 md:flex-row md:items-center"
          >
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar por nome, SKU, marca, modelo ou NCM..."
                className="pl-9"
              />
            </div>

            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as ProductListQuery["status"]);
                applyFilters(searchText, v, serialFilter);
              }}
            >
              <SelectTrigger className="w-full md:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="inactive">Inativos</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={serialFilter}
              onValueChange={(v) => {
                setSerialFilter(v as ProductListQuery["tracksSerial"]);
                applyFilters(searchText, statusFilter, v);
              }}
            >
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="Rastreio Serial" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os itens</SelectItem>
                <SelectItem value="yes">Controla Serial/IMEI</SelectItem>
                <SelectItem value="no">Sem serial individual</SelectItem>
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
          {products.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
              <PackageIcon className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                Nenhum produto cadastrado ainda
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                Cadastre os produtos que você vende ou usa nos atendimentos para controlar o estoque, pedidos de venda e emitir NF-e.
              </p>
              <Button onClick={openCreate} size="sm" className="mt-2 gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Cadastrar primeiro produto
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU / Produto</TableHead>
                  <TableHead>Fiscal (NCM / CFOP)</TableHead>
                  <TableHead className="text-right">Preço Venda</TableHead>
                  <TableHead className="text-right">Custo</TableHead>
                  <TableHead className="text-right">Estoque</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[100px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((item) => {
                  const stockQty = stockByProductId[item.id] ?? 0;
                  const minQty = Number(item.minStockQty);
                  const isLow = minQty > 0 && stockQty < minQty;

                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-semibold text-navy">
                              {item.sku}
                            </span>
                            <span className="font-medium text-foreground">{item.name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {item.brand || item.modelName ? (
                              <span>
                                {[item.brand, item.modelName].filter(Boolean).join(" · ")}
                              </span>
                            ) : null}
                            {item.tracksSerialNumber ? (
                              <span className="inline-flex items-center gap-1 rounded bg-sky/40 px-1.5 py-0.5 text-[11px] font-medium text-navy">
                                <BarcodeIcon className="h-3 w-3" />
                                Serial
                              </span>
                            ) : null}
                            {item.warrantyMonths > 0 ? (
                              <span>Garantia {item.warrantyMonths}m</span>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        <div>{item.ncm ? `NCM ${item.ncm}` : "Sem NCM"}</div>
                        {item.cfopInternal ? (
                          <div>
                            CFOP {item.cfopInternal}
                            {item.csosn ? ` · CSOSN ${item.csosn}` : ""}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right font-medium text-foreground">
                        {formatCurrency(Number(item.unitPrice))}
                        <span className="ml-1 text-xs text-muted-foreground">/{item.unit}</span>
                      </TableCell>
                      <TableCell className="text-right text-sm text-muted-foreground">
                        {item.costPrice !== null
                          ? formatCurrency(Number(item.costPrice))
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isLow ? "text-warning" : "text-foreground"
                          }`}
                        >
                          {isLow ? <AlertTriangleIcon className="h-3.5 w-3.5" /> : null}
                          {stockQty.toLocaleString("pt-BR")} {item.unit}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            item.status === "active"
                              ? "bg-primary/10 text-primary"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {productStatusLabels[item.status]}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => openEdit(item)}
                            title="Editar produto"
                          >
                            <PencilIcon className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => handleArchive(item)}
                            disabled={isPending}
                            title="Arquivar produto"
                          >
                            <Trash2Icon className="h-4 w-4" />
                          </Button>
                        </div>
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
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "Editar produto" : "Novo produto"}</DialogTitle>
            <DialogDescription>
              Dados comerciais, estoque e perfil fiscal compatível com NF-e (Modelo 55).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="prodSku">Código / SKU *</Label>
                <Input
                  id="prodSku"
                  value={values.sku}
                  onChange={(e) => setValues((v) => ({ ...v, sku: e.target.value }))}
                  placeholder="PROD-001"
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="prodName">Nome do produto *</Label>
                <Input
                  id="prodName"
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                  placeholder="Ex.: Shampoo Hidratante 300ml"
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="prodBrand">Marca</Label>
                <Input
                  id="prodBrand"
                  value={values.brand}
                  onChange={(e) => setValues((v) => ({ ...v, brand: e.target.value }))}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prodModel">Modelo / Linha</Label>
                <Input
                  id="prodModel"
                  value={values.modelName}
                  onChange={(e) => setValues((v) => ({ ...v, modelName: e.target.value }))}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prodUnit">Unidade</Label>
                <Input
                  id="prodUnit"
                  value={values.unit}
                  onChange={(e) => setValues((v) => ({ ...v, unit: e.target.value }))}
                  placeholder="UN"
                  maxLength={6}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prodWarranty">Garantia (meses)</Label>
                <Input
                  id="prodWarranty"
                  type="number"
                  min={0}
                  value={values.warrantyMonths}
                  onChange={(e) => setValues((v) => ({ ...v, warrantyMonths: e.target.value }))}
                />
              </div>
            </div>

            <div className={`grid gap-4 ${editingId ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
              <div className="space-y-1.5">
                <Label htmlFor="prodPrice">Preço de venda (R$)</Label>
                <Input
                  id="prodPrice"
                  type="number"
                  step="0.01"
                  min={0}
                  value={values.unitPrice}
                  onChange={(e) => setValues((v) => ({ ...v, unitPrice: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prodCost">Preço de custo (R$)</Label>
                <Input
                  id="prodCost"
                  type="number"
                  step="0.01"
                  min={0}
                  value={values.costPrice}
                  onChange={(e) => setValues((v) => ({ ...v, costPrice: e.target.value }))}
                />
              </div>
              {!editingId ? (
                <div className="space-y-1.5">
                  <Label htmlFor="prodInitialStock">Estoque inicial</Label>
                  <Input
                    id="prodInitialStock"
                    type="number"
                    step="1"
                    min={0}
                    value={values.initialStockQty}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, initialStockQty: e.target.value }))
                    }
                    placeholder="0"
                  />
                </div>
              ) : null}
              <div className="space-y-1.5">
                <Label htmlFor="prodMinStock">Estoque mínimo</Label>
                <Input
                  id="prodMinStock"
                  type="number"
                  step="1"
                  min={0}
                  value={values.minStockQty}
                  onChange={(e) => setValues((v) => ({ ...v, minStockQty: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prodCategory">Categoria financeira (DRE)</Label>
                <Select
                  value={values.defaultCategoryId || "none"}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, defaultCategoryId: val === "none" ? "" : val }))
                  }
                >
                  <SelectTrigger id="prodCategory">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem categoria padrão</SelectItem>
                    {incomeCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex cursor-pointer items-center gap-2.5 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                  <input
                    type="checkbox"
                    checked={values.tracksSerialNumber}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, tracksSerialNumber: e.target.checked }))
                    }
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Controlar número de série / IMEI / MAC</span>
                </label>
              </div>
            </div>

            <div className="space-y-3 border-t pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Perfil Fiscal NF-e (Opcional agora, pronto para emissão Modelo 55)
              </p>
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="prodNcm">NCM (8 dígitos)</Label>
                  <Input
                    id="prodNcm"
                    value={values.ncm}
                    onChange={(e) => setValues((v) => ({ ...v, ncm: e.target.value }))}
                    placeholder="85258929"
                    maxLength={8}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prodCest">CEST (7 dígitos)</Label>
                  <Input
                    id="prodCest"
                    value={values.cest}
                    onChange={(e) => setValues((v) => ({ ...v, cest: e.target.value }))}
                    placeholder="2106400"
                    maxLength={7}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prodCfopIn">CFOP Interno</Label>
                  <Input
                    id="prodCfopIn"
                    value={values.cfopInternal}
                    onChange={(e) => setValues((v) => ({ ...v, cfopInternal: e.target.value }))}
                    placeholder="5102"
                    maxLength={4}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prodCfopOut">CFOP Interest.</Label>
                  <Input
                    id="prodCfopOut"
                    value={values.cfopInterstate}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, cfopInterstate: e.target.value }))
                    }
                    placeholder="6102"
                    maxLength={4}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="prodOrigin">Origem Mercadoria</Label>
                  <Select
                    value={values.origin}
                    onValueChange={(val) => setValues((v) => ({ ...v, origin: val }))}
                  >
                    <SelectTrigger id="prodOrigin">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(productOriginLabels).map(([code, label]) => (
                        <SelectItem key={code} value={code}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prodCsosn">CSOSN (Simples)</Label>
                  <Input
                    id="prodCsosn"
                    value={values.csosn}
                    onChange={(e) => setValues((v) => ({ ...v, csosn: e.target.value }))}
                    placeholder="102"
                    maxLength={3}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="prodGtin">GTIN / EAN</Label>
                  <Input
                    id="prodGtin"
                    value={values.gtin}
                    onChange={(e) => setValues((v) => ({ ...v, gtin: e.target.value }))}
                    placeholder="78966376..."
                    maxLength={14}
                  />
                </div>
              </div>
            </div>

            {formState.error ? (
              <p className="text-sm font-medium text-destructive">{formState.error}</p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : editingId ? "Salvar alterações" : "Criar produto"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
