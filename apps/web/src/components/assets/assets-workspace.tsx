"use client";

import type { AssetOwnershipType, AssetStatus } from "@facila/shared";
import {
  CpuIcon,
  PencilIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  ShieldIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import {
  archiveAssetUnitAction,
  createAssetUnitAction,
  updateAssetUnitAction,
} from "@/actions/asset-units";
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
import {
  assetOwnershipTypeLabels,
  assetStatusLabels,
  type AssetUnitFormState,
  type AssetUnitListQuery,
} from "@/schemas/asset-units";
import type { AssetUnitRecord } from "@/server/dal/asset-units";
import type { ProductOption } from "@/server/dal/products";

type AssetsWorkspaceProps = {
  assets: AssetUnitRecord[];
  total: number;
  query: AssetUnitListQuery;
  products: ProductOption[];
  clients: Array<{ id: string; name: string }>;
  contracts: Array<{ id: string; clientId: string; name: string }>;
  locations: Array<{ id: string; name: string }>;
};

type AssetFormValues = {
  productId: string;
  name: string;
  brand: string;
  modelName: string;
  serialNumber: string;
  imeiOrMac: string;
  ownershipType: AssetOwnershipType;
  status: AssetStatus;
  stockLocationId: string;
  clientId: string;
  contractId: string;
  installedAt: string;
  warrantyEndsAt: string;
  notes: string;
};

const EMPTY_FORM: AssetFormValues = {
  productId: "",
  name: "",
  brand: "",
  modelName: "",
  serialNumber: "",
  imeiOrMac: "",
  ownershipType: "comodato",
  status: "installed",
  stockLocationId: "",
  clientId: "",
  contractId: "",
  installedAt: "",
  warrantyEndsAt: "",
  notes: "",
};

function dateToYmd(d: Date | null): string {
  if (!d) return "";
  return new Date(d).toISOString().slice(0, 10);
}

export function AssetsWorkspace({
  assets,
  total,
  query,
  products,
  clients,
  contracts,
  locations,
}: AssetsWorkspaceProps) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(query.q);
  const [ownershipFilter, setOwnershipFilter] = useState<string>(query.ownershipType);
  const [statusFilter, setStatusFilter] = useState<string>(query.status);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<AssetFormValues>(EMPTY_FORM);
  const [formState, setFormState] = useState<AssetUnitFormState>({});
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const clientById = useMemo(
    () => new Map(clients.map((c) => [c.id, c.name] as const)),
    [clients],
  );
  const contractById = useMemo(
    () => new Map(contracts.map((c) => [c.id, c.name] as const)),
    [contracts],
  );
  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p] as const)),
    [products],
  );

  const clientContracts = useMemo(
    () =>
      values.clientId ? contracts.filter((c) => c.clientId === values.clientId) : contracts,
    [contracts, values.clientId],
  );

  const comodatoCount = assets.filter((a) => a.ownershipType === "comodato").length;
  const installedCount = assets.filter((a) => a.status === "installed").length;
  const rmaCount = assets.filter((a) => a.status === "rma_warranty").length;

  function applyFilters(nextQ: string, nextOwn: string, nextStatus: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextOwn !== "all") params.set("ownershipType", nextOwn);
    if (nextStatus !== "all") params.set("status", nextStatus);
    if (query.clientId) params.set("clientId", query.clientId);
    const qs = params.toString();
    router.push(qs ? `/assets?${qs}` : "/assets");
  }

  function openCreate() {
    setEditingId(null);
    setValues({
      ...EMPTY_FORM,
      clientId: query.clientId ?? "",
    });
    setFormState({});
    setDialogOpen(true);
  }

  function openEdit(item: AssetUnitRecord) {
    setEditingId(item.id);
    setValues({
      productId: item.productId ?? "",
      name: item.name,
      brand: item.brand ?? "",
      modelName: item.modelName ?? "",
      serialNumber: item.serialNumber ?? "",
      imeiOrMac: item.imeiOrMac ?? "",
      ownershipType: item.ownershipType,
      status: item.status,
      stockLocationId: item.stockLocationId ?? "",
      clientId: item.clientId ?? "",
      contractId: item.contractId ?? "",
      installedAt: dateToYmd(item.installedAt),
      warrantyEndsAt: dateToYmd(item.warrantyEndsAt),
      notes: item.notes ?? "",
    });
    setFormState({});
    setDialogOpen(true);
  }

  function handleSelectProduct(productId: string) {
    if (productId === "none") {
      setValues((v) => ({ ...v, productId: "" }));
      return;
    }
    const prod = productById.get(productId);
    setValues((v) => ({
      ...v,
      productId,
      name: v.name || prod?.name || "",
    }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = editingId
        ? await updateAssetUnitAction(editingId, values)
        : await createAssetUnitAction(values);

      setFormState(res);
      if (res.success) {
        setDialogOpen(false);
        setFeedback({
          kind: "success",
          text: editingId ? "Ativo atualizado." : "Equipamento/ativo cadastrado com sucesso.",
        });
        router.refresh();
      }
    });
  }

  function handleArchive(item: AssetUnitRecord) {
    if (!confirm(`Deseja baixar/arquivar o ativo "${item.name}"?`)) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await archiveAssetUnitAction(item.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: "Equipamento baixado." });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ativos & Comodato"
        description="Rastreabilidade por número de série, IMEI/MAC, garantia e custódia de equipamentos instalados em clientes."
        actions={
          <Button onClick={openCreate} className="gap-2">
            <PlusIcon className="h-4 w-4" />
            Novo ativo
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Total de ativos</p>
            <p className="mt-1 text-2xl font-bold text-foreground">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Em Comodato</p>
            <p className="mt-1 text-2xl font-bold text-navy">{comodatoCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Instalados em clientes</p>
            <p className="mt-1 text-2xl font-bold text-primary">{installedCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Em Garantia / RMA</p>
            <p className="mt-1 text-2xl font-bold text-warning">{rmaCount}</p>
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
              applyFilters(searchText, ownershipFilter, statusFilter);
            }}
            className="flex flex-col gap-3 md:flex-row md:items-center"
          >
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Buscar por nome, número de série, IMEI/MAC, marca..."
                className="pl-9"
              />
            </div>
            <Select
              value={ownershipFilter}
              onValueChange={(v) => {
                setOwnershipFilter(v);
                applyFilters(searchText, v, statusFilter);
              }}
            >
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="Regime" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os regimes</SelectItem>
                {Object.entries(assetOwnershipTypeLabels).map(([k, label]) => (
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
                applyFilters(searchText, ownershipFilter, v);
              }}
            >
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                {Object.entries(assetStatusLabels).map(([k, label]) => (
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
          {assets.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
              <CpuIcon className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                Nenhum equipamento ou ativo cadastrado
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                Cadastre centrais, câmeras, aparelhos de ar-condicionado ou inversores instalados para acompanhar garantia, comodato e histórico nas OS.
              </p>
              <Button onClick={openCreate} size="sm" className="mt-2 gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Cadastrar primeiro ativo
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Equipamento / Serial</TableHead>
                  <TableHead>Cliente / Contrato</TableHead>
                  <TableHead>Regime</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Garantia até</TableHead>
                  <TableHead className="w-[100px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assets.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{item.name}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {item.serialNumber ? (
                          <span className="font-mono font-medium text-navy">
                            S/N: {item.serialNumber}
                          </span>
                        ) : null}
                        {item.imeiOrMac ? (
                          <span className="font-mono">IMEI/MAC: {item.imeiOrMac}</span>
                        ) : null}
                        {item.brand || item.modelName ? (
                          <span>
                            {[item.brand, item.modelName].filter(Boolean).join(" · ")}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      <div className="font-medium text-foreground">
                        {item.clientId ? clientById.get(item.clientId) ?? "Cliente" : "Em custódia interna"}
                      </div>
                      {item.contractId ? (
                        <p className="text-xs text-muted-foreground">
                          Contrato: {contractById.get(item.contractId) ?? "Vinculado"}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.ownershipType === "comodato"
                            ? "bg-sky/50 text-navy"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {item.ownershipType === "comodato" ? (
                          <ShieldIcon className="h-3 w-3" />
                        ) : null}
                        {assetOwnershipTypeLabels[item.ownershipType]}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs font-medium text-foreground">
                      {assetStatusLabels[item.status]}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {item.warrantyEndsAt
                        ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
                            new Date(item.warrantyEndsAt),
                          )
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-primary"
                          asChild
                          title="Etiqueta QR Code & Autoatendimento"
                        >
                          <Link href={`/assets/${item.id}/label`}>
                            <QrCodeIcon className="h-4 w-4" />
                          </Link>
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(item)}
                          title="Editar ativo"
                        >
                          <PencilIcon className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => handleArchive(item)}
                          disabled={isPending}
                          title="Baixar ativo"
                        >
                          <Trash2Icon className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingId ? "Editar ativo" : "Novo equipamento / ativo"}</DialogTitle>
            <DialogDescription>
              Vincule o equipamento ao cliente, contrato de comodato e número de série para rastreio completo nas Ordens de Serviço.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Produto do catálogo (opcional)</Label>
                <Select
                  value={values.productId || "none"}
                  onValueChange={handleSelectProduct}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Equipamento avulso" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Equipamento avulso / já existente</SelectItem>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assetName">Identificação / Nome *</Label>
                <Input
                  id="assetName"
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                  placeholder="Central Alarme AMT 4010 Smart"
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="assetSerial">Número de Série</Label>
                <Input
                  id="assetSerial"
                  value={values.serialNumber}
                  onChange={(e) => setValues((v) => ({ ...v, serialNumber: e.target.value }))}
                  placeholder="SN-987654"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assetImei">IMEI / MAC</Label>
                <Input
                  id="assetImei"
                  value={values.imeiOrMac}
                  onChange={(e) => setValues((v) => ({ ...v, imeiOrMac: e.target.value }))}
                  placeholder="AA:BB:CC:DD"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assetBrand">Marca</Label>
                <Input
                  id="assetBrand"
                  value={values.brand}
                  onChange={(e) => setValues((v) => ({ ...v, brand: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assetModel">Modelo</Label>
                <Input
                  id="assetModel"
                  value={values.modelName}
                  onChange={(e) => setValues((v) => ({ ...v, modelName: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Regime / Propriedade</Label>
                <Select
                  value={values.ownershipType}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, ownershipType: val as AssetOwnershipType }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(assetOwnershipTypeLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Status atual</Label>
                <Select
                  value={values.status}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, status: val as AssetStatus }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(assetStatusLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Local de Estoque (se interno)</Label>
                <Select
                  value={values.stockLocationId || "none"}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, stockLocationId: val === "none" ? "" : val }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Nenhum" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No cliente / sem local</SelectItem>
                    {locations.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Cliente</Label>
                <Select
                  value={values.clientId || "none"}
                  onValueChange={(val) =>
                    setValues((v) => ({
                      ...v,
                      clientId: val === "none" ? "" : val,
                      contractId: "",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sem cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem cliente vinculado</SelectItem>
                    {clients.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Contrato (Comodato / Recorrência)</Label>
                <Select
                  value={values.contractId || "none"}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, contractId: val === "none" ? "" : val }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Sem contrato" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem contrato vinculado</SelectItem>
                    {clientContracts.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="assetInstalledAt">Data da instalação</Label>
                <Input
                  id="assetInstalledAt"
                  type="date"
                  value={values.installedAt}
                  onChange={(e) => setValues((v) => ({ ...v, installedAt: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assetWarranty">Garantia válida até</Label>
                <Input
                  id="assetWarranty"
                  type="date"
                  value={values.warrantyEndsAt}
                  onChange={(e) => setValues((v) => ({ ...v, warrantyEndsAt: e.target.value }))}
                />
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
                {isPending ? "Salvando..." : editingId ? "Salvar" : "Cadastrar ativo"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
