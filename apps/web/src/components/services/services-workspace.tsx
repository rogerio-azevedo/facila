"use client";

import { ClockIcon, PencilIcon, PlusIcon, SearchIcon, Trash2Icon, WrenchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import {
  archiveServiceCatalogAction,
  createServiceCatalogAction,
  updateServiceCatalogAction,
} from "@/actions/service-catalog";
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
  serviceCatalogUnitLabels,
  type ServiceCatalogFormState,
  type ServiceCatalogListQuery,
} from "@/schemas/service-catalog";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { ServiceCatalogListItem } from "@/server/dal/service-catalog";

type ServicesWorkspaceProps = {
  services: ServiceCatalogListItem[];
  total: number;
  query: ServiceCatalogListQuery;
  serviceProfiles: Array<{ id: string; name: string }>;
  incomeCategories: FinancialCategoryOption[];
};

type ServiceFormValues = {
  code: string;
  name: string;
  description: string;
  unit: "HR" | "UN" | "VISITA" | "PONTO";
  unitPrice: string;
  estimatedCost: string;
  estimatedDurationMinutes: string;
  issuerServiceProfileId: string;
  defaultCategoryId: string;
  status: "active" | "inactive";
};

const EMPTY_FORM: ServiceFormValues = {
  code: "",
  name: "",
  description: "",
  unit: "VISITA",
  unitPrice: "0",
  estimatedCost: "0",
  estimatedDurationMinutes: "60",
  issuerServiceProfileId: "",
  defaultCategoryId: "",
  status: "active",
};

export function ServicesWorkspace({
  services,
  total,
  query,
  serviceProfiles,
  incomeCategories,
}: ServicesWorkspaceProps) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(query.q);
  const [statusFilter, setStatusFilter] = useState(query.status);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<ServiceFormValues>(EMPTY_FORM);
  const [formState, setFormState] = useState<ServiceCatalogFormState>({});
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const profileById = useMemo(
    () => new Map(serviceProfiles.map((p) => [p.id, p.name] as const)),
    [serviceProfiles],
  );

  function applyFilters(nextQ: string, nextStatus: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextStatus !== "all") params.set("status", nextStatus);
    const qs = params.toString();
    router.push(qs ? `/services?${qs}` : "/services");
  }

  function openCreate() {
    setEditingId(null);
    setValues(EMPTY_FORM);
    setFormState({});
    setDialogOpen(true);
  }

  function openEdit(item: ServiceCatalogListItem) {
    setEditingId(item.id);
    setValues({
      code: item.code,
      name: item.name,
      description: item.description ?? "",
      unit: item.unit,
      unitPrice: String(Number(item.unitPrice)),
      estimatedCost: item.estimatedCost !== null ? String(Number(item.estimatedCost)) : "0",
      estimatedDurationMinutes: String(item.estimatedDurationMinutes),
      issuerServiceProfileId: item.issuerServiceProfileId ?? "",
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
        estimatedCost: Number(values.estimatedCost || 0),
        estimatedDurationMinutes: Number(values.estimatedDurationMinutes || 60),
      };

      const res = editingId
        ? await updateServiceCatalogAction(editingId, payload)
        : await createServiceCatalogAction(payload);

      setFormState(res);
      if (res.success) {
        setDialogOpen(false);
        setFeedback({
          kind: "success",
          text: editingId ? "Serviço atualizado com sucesso." : "Serviço cadastrado com sucesso.",
        });
        router.refresh();
      }
    });
  }

  function handleArchive(item: ServiceCatalogListItem) {
    if (!confirm(`Deseja arquivar o serviço "${item.name}"?`)) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await archiveServiceCatalogAction(item.id);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: "Serviço arquivado." });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogo de Serviços"
        description="Mão de obra, visitas técnicas e instalações integradas ao perfil fiscal NFS-e."
        actions={
          <Button onClick={openCreate} className="gap-2">
            <PlusIcon className="h-4 w-4" />
            Novo serviço
          </Button>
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

      <Card>
        <CardContent className="p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters(searchText, statusFilter);
            }}
            className="flex flex-col gap-3 md:flex-row md:items-center"
          >
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={`Buscar entre ${total} serviços por código ou nome...`}
                className="pl-9"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as ServiceCatalogListQuery["status"]);
                applyFilters(searchText, v);
              }}
            >
              <SelectTrigger className="w-full md:w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos status</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="inactive">Inativos</SelectItem>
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
          {services.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
              <WrenchIcon className="h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm font-medium text-foreground">
                Nenhum serviço cadastrado ainda
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                Cadastre visitas técnicas, instalações, manutenções preventivas e horas técnicas para agilizar orçamentos e OS.
              </p>
              <Button onClick={openCreate} size="sm" className="mt-2 gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Cadastrar primeiro serviço
              </Button>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código / Serviço</TableHead>
                  <TableHead>Unidade & Duração</TableHead>
                  <TableHead>Perfil Fiscal NFS-e</TableHead>
                  <TableHead className="text-right">Preço Padrão</TableHead>
                  <TableHead className="w-[100px] text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {services.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-navy">
                          {item.code}
                        </span>
                        <span className="font-medium text-foreground">{item.name}</span>
                      </div>
                      {item.description ? (
                        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">
                          {item.description}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      <div className="flex items-center gap-2">
                        <span>{serviceCatalogUnitLabels[item.unit]}</span>
                        <span className="inline-flex items-center gap-1 text-xs">
                          <ClockIcon className="h-3 w-3" />
                          {item.estimatedDurationMinutes} min
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {item.issuerServiceProfileId
                        ? profileById.get(item.issuerServiceProfileId) ?? "Vinculado"
                        : "Padrão do emissor"}
                    </TableCell>
                    <TableCell className="text-right font-medium text-foreground">
                      {formatCurrency(Number(item.unitPrice))}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => openEdit(item)}
                          title="Editar serviço"
                        >
                          <PencilIcon className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => handleArchive(item)}
                          disabled={isPending}
                          title="Arquivar serviço"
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
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? "Editar serviço" : "Novo serviço"}</DialogTitle>
            <DialogDescription>
              Defina preço padrão, tempo estimado e perfil fiscal NFS-e para uso em Ordens de Serviço e faturamento.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="svcCode">Código *</Label>
                <Input
                  id="svcCode"
                  value={values.code}
                  onChange={(e) => setValues((v) => ({ ...v, code: e.target.value }))}
                  placeholder="VIS-CORR"
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="svcName">Nome do serviço *</Label>
                <Input
                  id="svcName"
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                  placeholder="Visita Técnica Corretiva"
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="svcUnit">Unidade</Label>
                <Select
                  value={values.unit}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, unit: val as ServiceFormValues["unit"] }))
                  }
                >
                  <SelectTrigger id="svcUnit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(serviceCatalogUnitLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="svcPrice">Preço (R$)</Label>
                <Input
                  id="svcPrice"
                  type="number"
                  step="0.01"
                  min={0}
                  value={values.unitPrice}
                  onChange={(e) => setValues((v) => ({ ...v, unitPrice: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="svcDuration">Duração (min)</Label>
                <Input
                  id="svcDuration"
                  type="number"
                  min={5}
                  value={values.estimatedDurationMinutes}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, estimatedDurationMinutes: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="svcProfile">Perfil Fiscal NFS-e</Label>
                <Select
                  value={values.issuerServiceProfileId || "none"}
                  onValueChange={(val) =>
                    setValues((v) => ({
                      ...v,
                      issuerServiceProfileId: val === "none" ? "" : val,
                    }))
                  }
                >
                  <SelectTrigger id="svcProfile">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Padrão do emissor</SelectItem>
                    {serviceProfiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="svcCat">Categoria Financeira</Label>
                <Select
                  value={values.defaultCategoryId || "none"}
                  onValueChange={(val) =>
                    setValues((v) => ({ ...v, defaultCategoryId: val === "none" ? "" : val }))
                  }
                >
                  <SelectTrigger id="svcCat">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem categoria padrão</SelectItem>
                    {incomeCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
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
                {isPending ? "Salvando..." : editingId ? "Salvar" : "Criar serviço"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
