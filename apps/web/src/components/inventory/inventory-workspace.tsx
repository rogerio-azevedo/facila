"use client";

import type { StockLocationType, StockMovementType } from "@facila/shared";
import {
  ArrowLeftRightIcon,
  ArrowUpDownIcon,
  BoxesIcon,
  PackageIcon,
  PlusIcon,
  TruckIcon,
  WarehouseIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import { createStockLocationAction } from "@/actions/stock-locations";
import { createStockMovementAction, transferStockAction } from "@/actions/stock-movements";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { stockLocationTypeLabels } from "@/schemas/stock-locations";
import { stockMovementTypeLabels } from "@/schemas/stock-movements";
import type { TechnicianOption } from "@/server/dal/company-members";
import type { ProductOption } from "@/server/dal/products";
import type { StockBalanceRecord } from "@/server/dal/stock-balances";
import type { StockLocationRecord } from "@/server/dal/stock-locations";
import type { StockMovementRecord } from "@/server/dal/stock-movements";

type InventoryWorkspaceProps = {
  canManage: boolean;
  isTechnician: boolean;
  locations: StockLocationRecord[];
  products: ProductOption[];
  balances: StockBalanceRecord[];
  movements: StockMovementRecord[];
  technicians: TechnicianOption[];
};

export function InventoryWorkspace({
  canManage,
  isTechnician,
  locations,
  products,
  balances,
  movements,
  technicians,
}: InventoryWorkspaceProps) {
  const router = useRouter();
  const [selectedLocationId, setSelectedLocationId] = useState<string>("all");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // Movement dialog
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveProductId, setMoveProductId] = useState(products[0]?.id ?? "");
  const [moveLocationId, setMoveLocationId] = useState(locations[0]?.id ?? "");
  const [moveType, setMoveType] = useState<StockMovementType>("in_purchase");
  const [moveDirection, setMoveDirection] = useState<"in" | "out">("in");
  const [moveQty, setMoveQty] = useState("1");
  const [moveSerials, setMoveSerials] = useState("");
  const [moveNotes, setMoveNotes] = useState("");
  const [moveError, setMoveError] = useState<string | null>(null);

  // Transfer dialog
  const [transferOpen, setTransferOpen] = useState(false);
  const [trProductId, setTrProductId] = useState(products[0]?.id ?? "");
  const [trFromId, setTrFromId] = useState(locations[0]?.id ?? "");
  const [trToId, setTrToId] = useState(locations[1]?.id ?? locations[0]?.id ?? "");
  const [trQty, setTrQty] = useState("1");
  const [trSerials, setTrSerials] = useState("");
  const [trNotes, setTrNotes] = useState("");
  const [trError, setTrError] = useState<string | null>(null);

  // Location dialog
  const [locOpen, setLocOpen] = useState(false);
  const [locName, setLocName] = useState("");
  const [locCode, setLocCode] = useState("");
  const [locType, setLocType] = useState<StockLocationType>("warehouse");
  const [locTechUserId, setLocTechUserId] = useState("");
  const [locError, setLocError] = useState<string | null>(null);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p] as const)),
    [products],
  );
  const locationById = useMemo(
    () => new Map(locations.map((l) => [l.id, l] as const)),
    [locations],
  );

  const hasMultipleLocations = locations.length > 1;
  const selectedMoveProduct = productById.get(moveProductId);
  const selectedTransferProduct = productById.get(trProductId);

  function openMovementModal(preset?: { productId?: string; locationId?: string }) {
    setMoveError(null);
    setMoveProductId(preset?.productId ?? (moveProductId || products[0]?.id || ""));
    setMoveLocationId(
      preset?.locationId ??
        (selectedLocationId !== "all" ? selectedLocationId : locations[0]?.id ?? ""),
    );
    setMoveOpen(true);
  }

  const filteredBalances = useMemo(() => {
    return balances
      .filter((b) => selectedLocationId === "all" || b.locationId === selectedLocationId)
      .filter((b) => Number(b.quantity) !== 0)
      .sort((a, b) => Number(b.quantity) - Number(a.quantity));
  }, [balances, selectedLocationId]);

  function handleMovementSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMoveError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await createStockMovementAction({
        productId: moveProductId,
        locationId: moveLocationId,
        movementType: moveType,
        adjustmentDirection: moveType === "adjustment" ? moveDirection : undefined,
        quantity: Number(moveQty || 0),
        serialNumbers: moveSerials,
        notes: moveNotes || null,
      });
      if (res.error) {
        setMoveError(res.error);
        return;
      }
      setMoveOpen(false);
      setMoveQty("1");
      setMoveSerials("");
      setMoveNotes("");
      setFeedback({ kind: "success", text: "Movimentação de estoque registrada com sucesso." });
      router.refresh();
    });
  }

  function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTrError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await transferStockAction({
        productId: trProductId,
        fromLocationId: trFromId,
        toLocationId: trToId,
        quantity: Number(trQty || 0),
        serialNumbers: trSerials,
        notes: trNotes || null,
      });
      if (res.error) {
        setTrError(res.error);
        return;
      }
      setTransferOpen(false);
      setTrQty("1");
      setTrSerials("");
      setTrNotes("");
      setFeedback({ kind: "success", text: "Transferência entre locais concluída." });
      router.refresh();
    });
  }

  function handleCreateLocation(e: React.FormEvent) {
    e.preventDefault();
    setLocError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await createStockLocationAction({
        name: locName,
        code: locCode || null,
        type: locType,
        technicianUserId: locType === "technician_van" ? locTechUserId || null : null,
        isDefault: false,
        active: true,
      });
      if (res.error) {
        setLocError(res.error);
        return;
      }
      setLocOpen(false);
      setLocName("");
      setLocCode("");
      setLocTechUserId("");
      setFeedback({ kind: "success", text: "Local de estoque criado com sucesso." });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isTechnician ? "Meu Estoque" : "Estoque"}
        description={
          isTechnician
            ? "Produtos e peças disponíveis na sua viatura para atendimento."
            : "Acompanhe o saldo dos seus produtos para venda, registre entradas e saídas ou transfira entre locais."
        }
        actions={
          canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setLocOpen(true)} className="gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Novo local
              </Button>
              {locations.length >= 2 && products.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTransferOpen(true)}
                  className="gap-1.5"
                >
                  <ArrowLeftRightIcon className="h-4 w-4" />
                  Transferir
                </Button>
              ) : null}
              {products.length > 0 ? (
                <Button size="sm" onClick={() => openMovementModal()} className="gap-1.5">
                  <ArrowUpDownIcon className="h-4 w-4" />
                  Movimentar estoque
                </Button>
              ) : (
                <Button size="sm" asChild className="gap-1.5">
                  <Link href="/products">
                    <PackageIcon className="h-4 w-4" />
                    Cadastrar produto
                  </Link>
                </Button>
              )}
            </div>
          ) : null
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {locations.length === 0 ? (
          <Card className="sm:col-span-2 lg:col-span-4">
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              {isTechnician
                ? "Nenhuma viatura ou estoque técnico vinculado ao seu usuário ainda."
                : "Nenhum local de estoque cadastrado."}
            </CardContent>
          </Card>
        ) : (
          locations.map((loc) => {
            const locTotal = balances
              .filter((b) => b.locationId === loc.id)
              .reduce((acc, b) => acc + Number(b.quantity), 0);
            const active = selectedLocationId === loc.id;

            return (
              <button
                key={loc.id}
                type="button"
                onClick={() =>
                  setSelectedLocationId((curr) => (curr === loc.id ? "all" : loc.id))
                }
                className={`rounded-lg border p-4 text-left transition-colors ${
                  active
                    ? "border-primary bg-sky/20"
                    : "border-border bg-card hover:bg-muted/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    {loc.type === "technician_van" ? (
                      <TruckIcon className="h-3.5 w-3.5 text-primary" />
                    ) : (
                      <WarehouseIcon className="h-3.5 w-3.5 text-navy" />
                    )}
                    {stockLocationTypeLabels[loc.type]}
                  </span>
                  {loc.isDefault ? (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      Padrão
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 font-semibold text-foreground">{loc.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {locTotal.toLocaleString("pt-BR")} un. em estoque
                </p>
              </button>
            );
          })
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Produtos em estoque
            {selectedLocationId !== "all"
              ? ` — ${locationById.get(selectedLocationId)?.name ?? ""}`
              : hasMultipleLocations
                ? " (todos os locais)"
                : ""}
          </CardTitle>
          <CardDescription>
            Quantidade disponível para venda e atendimento.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {filteredBalances.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
              <BoxesIcon className="h-9 w-9 text-muted-foreground/50" />
              {products.length === 0 && canManage ? (
                <>
                  <p className="text-sm font-medium text-foreground">
                    Nenhum produto cadastrado ainda
                  </p>
                  <p className="max-w-md text-xs text-muted-foreground">
                    Cadastre os itens que você vende em Produtos (com preço, estoque inicial e NCM) para acompanhar o saldo aqui.
                  </p>
                  <Button size="sm" asChild className="mt-2 gap-1.5">
                    <Link href="/products">
                      <PackageIcon className="h-4 w-4" />
                      Ir para Produtos
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-foreground">
                    Nenhum produto com estoque neste local
                  </p>
                  <p className="max-w-md text-xs text-muted-foreground">
                    {canManage
                      ? "Registre uma entrada de compra ou ajuste inicial para colocar unidades disponíveis."
                      : "Quando o escritório transferir itens para o seu local, eles aparecerão aqui."}
                  </p>
                  {canManage && products.length > 0 ? (
                    <Button
                      size="sm"
                      onClick={() => openMovementModal()}
                      className="mt-2 gap-1.5"
                    >
                      <ArrowUpDownIcon className="h-4 w-4" />
                      Registrar entrada de estoque
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produto</TableHead>
                  {hasMultipleLocations ? <TableHead>Local</TableHead> : null}
                  <TableHead className="text-right">Em estoque</TableHead>
                  <TableHead className="text-right">Atualizado em</TableHead>
                  {canManage ? <TableHead className="w-[120px] text-right">Ação</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBalances.map((bal) => {
                  const prod = productById.get(bal.productId);
                  const loc = locationById.get(bal.locationId);
                  return (
                    <TableRow key={bal.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-navy">
                            {prod?.sku ?? "—"}
                          </span>
                          <span className="font-medium text-foreground">
                            {prod?.name ?? bal.productId}
                          </span>
                        </div>
                      </TableCell>
                      {hasMultipleLocations ? (
                        <TableCell className="text-sm text-muted-foreground">
                          {loc?.name ?? "—"}
                        </TableCell>
                      ) : null}
                      <TableCell className="text-right font-semibold text-foreground">
                        {Number(bal.quantity).toLocaleString("pt-BR")} {prod?.unit ?? "UN"}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(bal.updatedAt))}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() =>
                              openMovementModal({
                                productId: bal.productId,
                                locationId: bal.locationId,
                              })
                            }
                          >
                            Movimentar
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Histórico de movimentações</CardTitle>
            <CardDescription>
              Últimas entradas de compra, saídas por venda, ajustes e transferências.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {movements.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Nenhuma movimentação registrada ainda.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Movimento</TableHead>
                    <TableHead>Produto</TableHead>
                    {hasMultipleLocations ? <TableHead>Local</TableHead> : null}
                    <TableHead className="text-right">Quantidade</TableHead>
                    <TableHead className="text-right">Saldo após</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movements.map((mov) => {
                    const prod = productById.get(mov.productId);
                    const loc = locationById.get(mov.locationId);
                    const delta = Number(mov.quantityDelta);

                    return (
                      <TableRow key={mov.id}>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Intl.DateTimeFormat("pt-BR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(mov.createdAt))}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-foreground">
                          {stockMovementTypeLabels[mov.movementType]}
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium text-foreground">
                            {prod?.name ?? mov.productId}
                          </div>
                          {mov.notes ? (
                            <p className="text-xs text-muted-foreground">{mov.notes}</p>
                          ) : null}
                        </TableCell>
                        {hasMultipleLocations ? (
                          <TableCell className="text-sm text-muted-foreground">
                            {loc?.name ?? "—"}
                          </TableCell>
                        ) : null}
                        <TableCell
                          className={`text-right font-mono text-sm font-semibold ${
                            delta >= 0 ? "text-primary" : "text-destructive"
                          }`}
                        >
                          {delta >= 0 ? `+${delta}` : delta}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm text-foreground">
                          {Number(mov.balanceAfter).toLocaleString("pt-BR")}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Dialog: Movimentação */}
      <Dialog open={moveOpen} onOpenChange={setMoveOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Movimentar estoque</DialogTitle>
            <DialogDescription>
              Registre uma entrada de compra, devolução ou ajuste na quantidade em estoque.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleMovementSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Produto *</Label>
              <Select value={moveProductId} onValueChange={setMoveProductId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um produto" />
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
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Local *</Label>
                <Select value={moveLocationId} onValueChange={setMoveLocationId}>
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
                <Label>Tipo de movimento *</Label>
                <Select
                  value={moveType}
                  onValueChange={(v) => setMoveType(v as StockMovementType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in_purchase">Entrada (Compra)</SelectItem>
                    <SelectItem value="in_return">Entrada (Retorno)</SelectItem>
                    <SelectItem value="adjustment">Ajuste de Inventário</SelectItem>
                    <SelectItem value="rma_in">Entrada em RMA / Garantia</SelectItem>
                    <SelectItem value="rma_out">Saída de RMA / Garantia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="movQty">Quantidade *</Label>
                <Input
                  id="movQty"
                  type="number"
                  step="0.01"
                  min={0.01}
                  value={moveQty}
                  onChange={(e) => setMoveQty(e.target.value)}
                  required
                />
              </div>
              {moveType === "adjustment" ? (
                <div className="space-y-1.5">
                  <Label>Direção do ajuste</Label>
                  <Select
                    value={moveDirection}
                    onValueChange={(v) => setMoveDirection(v as "in" | "out")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="in">Adicionar (+)</SelectItem>
                      <SelectItem value="out">Subtrair (-)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
            {selectedMoveProduct?.tracksSerialNumber ? (
              <div className="space-y-1.5">
                <Label htmlFor="movSerials">
                  Números de série (opcional, separados por vírgula)
                </Label>
                <Input
                  id="movSerials"
                  value={moveSerials}
                  onChange={(e) => setMoveSerials(e.target.value)}
                  placeholder="SN001, SN002"
                />
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="movNotes">Observação</Label>
              <Input
                id="movNotes"
                value={moveNotes}
                onChange={(e) => setMoveNotes(e.target.value)}
                placeholder="Ex.: NF-e de compra #1234"
              />
            </div>
            {moveError ? <p className="text-sm font-medium text-destructive">{moveError}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setMoveOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Registrando..." : "Confirmar movimento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Transferência */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Transferir estoque entre locais</DialogTitle>
            <DialogDescription>
              Retira a quantidade da origem e adiciona no destino automaticamente.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransferSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Produto *</Label>
              <Select value={trProductId} onValueChange={setTrProductId}>
                <SelectTrigger>
                  <SelectValue />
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
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Origem *</Label>
                <Select value={trFromId} onValueChange={setTrFromId}>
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
                <Label>Destino *</Label>
                <Select value={trToId} onValueChange={setTrToId}>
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
            </div>
            <div className={`grid gap-4 ${selectedTransferProduct?.tracksSerialNumber ? "sm:grid-cols-2" : ""}`}>
              <div className="space-y-1.5">
                <Label htmlFor="trQty">Quantidade *</Label>
                <Input
                  id="trQty"
                  type="number"
                  step="0.01"
                  min={0.01}
                  value={trQty}
                  onChange={(e) => setTrQty(e.target.value)}
                  required
                />
              </div>
              {selectedTransferProduct?.tracksSerialNumber ? (
                <div className="space-y-1.5">
                  <Label htmlFor="trSerials">Seriais (opcional)</Label>
                  <Input
                    id="trSerials"
                    value={trSerials}
                    onChange={(e) => setTrSerials(e.target.value)}
                    placeholder="SN001, SN002"
                  />
                </div>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="trNotes">Observação</Label>
              <Input
                id="trNotes"
                value={trNotes}
                onChange={(e) => setTrNotes(e.target.value)}
                placeholder="Ex.: Reposição de loja ou viatura"
              />
            </div>
            {trError ? <p className="text-sm font-medium text-destructive">{trError}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Transferindo..." : "Confirmar transferência"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog: Novo Local */}
      <Dialog open={locOpen} onOpenChange={setLocOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Novo local de estoque</DialogTitle>
            <DialogDescription>
              Crie outro depósito, loja, estoque de garantia ou viatura de atendimento.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateLocation} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="locName">Nome *</Label>
              <Input
                id="locName"
                value={locName}
                onChange={(e) => setLocName(e.target.value)}
                placeholder="Ex.: Estoque Loja 2 ou Viatura 01"
                required
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="locCode">Código</Label>
                <Input
                  id="locCode"
                  value={locCode}
                  onChange={(e) => setLocCode(e.target.value)}
                  placeholder="LOJA-02"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Tipo</Label>
                <Select
                  value={locType}
                  onValueChange={(v) => setLocType(v as StockLocationType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="warehouse">Almoxarifado / Estoque</SelectItem>
                    <SelectItem value="technician_van">Viatura / Técnico</SelectItem>
                    <SelectItem value="rma">RMA / Garantia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {locType === "technician_van" ? (
              <div className="space-y-1.5">
                <Label>Técnico responsável</Label>
                <Select
                  value={locTechUserId || "none"}
                  onValueChange={(v) => setLocTechUserId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o técnico" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem vínculo específico</SelectItem>
                    {technicians.map((t) => (
                      <SelectItem key={t.userId} value={t.userId}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {locError ? <p className="text-sm font-medium text-destructive">{locError}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLocOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Criar local"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
