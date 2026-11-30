"use client";

import { PencilIcon, PlusIcon, SearchIcon, Trash2Icon, TruckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";

import {
  archiveSupplierAction,
  createSupplierAction,
  updateSupplierAction,
} from "@/actions/suppliers";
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
import { formatDocument, formatPhone } from "@/lib/format-document";
import {
  supplierPersonTypeLabels,
  type SupplierFormState,
  type SupplierListQuery,
} from "@/schemas/suppliers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { SupplierListItem } from "@/server/dal/suppliers";

type SuppliersWorkspaceProps = {
  suppliers: SupplierListItem[];
  total: number;
  query: SupplierListQuery;
  expenseCategories: FinancialCategoryOption[];
};

type SupplierFormValues = {
  name: string;
  legalName: string;
  personType: "individual" | "organization";
  document: string;
  email: string;
  phone: string;
  defaultCategoryId: string;
  pixKey: string;
  notes: string;
};

const EMPTY_FORM: SupplierFormValues = {
  name: "",
  legalName: "",
  personType: "organization",
  document: "",
  email: "",
  phone: "",
  defaultCategoryId: "",
  pixKey: "",
  notes: "",
};

export function SuppliersWorkspace({
  suppliers,
  total,
  query,
  expenseCategories,
}: SuppliersWorkspaceProps) {
  const router = useRouter();
  const [searchText, setSearchText] = useState(query.q);
  const [personFilter, setPersonFilter] = useState<string>(query.personType ?? "all");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [values, setValues] = useState<SupplierFormValues>(EMPTY_FORM);
  const [formState, setFormState] = useState<SupplierFormState>({});
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const categoryById = useMemo(
    () => new Map(expenseCategories.map((cat) => [cat.id, cat] as const)),
    [expenseCategories],
  );

  function applyFilters(nextQ: string, nextPersonType: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextPersonType !== "all") params.set("personType", nextPersonType);
    const qs = params.toString();
    router.push(qs ? `/suppliers?${qs}` : "/suppliers");
  }

  function openCreate() {
    setEditingId(null);
    setValues(EMPTY_FORM);
    setFormState({});
    setDialogOpen(true);
  }

  function openEdit(supplier: SupplierListItem) {
    setEditingId(supplier.id);
    setValues({
      name: supplier.name,
      legalName: supplier.legalName ?? "",
      personType: supplier.personType,
      document: supplier.document
        ? formatDocument(supplier.document, supplier.personType)
        : "",
      email: supplier.email ?? "",
      phone: supplier.phone ? formatPhone(supplier.phone) : "",
      defaultCategoryId: supplier.defaultCategoryId ?? "",
      pixKey: supplier.pixKey ?? "",
      notes: supplier.notes ?? "",
    });
    setFormState({});
    setDialogOpen(true);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormState({});
    setFeedback(null);

    startTransition(async () => {
      const payload = {
        ...values,
        defaultCategoryId: values.defaultCategoryId || null,
      };
      const result = editingId
        ? await updateSupplierAction(editingId, payload)
        : await createSupplierAction(payload);

      if (!result.success) {
        setFormState(result);
        return;
      }

      setDialogOpen(false);
      setFeedback({
        kind: "success",
        text: editingId ? "Fornecedor atualizado com sucesso." : "Fornecedor cadastrado com sucesso.",
      });
      router.refresh();
    });
  }

  function handleArchive(supplier: SupplierListItem) {
    if (!window.confirm(`Deseja arquivar o fornecedor "${supplier.name}"?`)) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const result = await archiveSupplierAction(supplier.id);
      if (!result.success) {
        setFeedback({
          kind: "error",
          text: result.errors?.form?.join(", ") ?? "Não foi possível arquivar o fornecedor.",
        });
        return;
      }
      setFeedback({ kind: "success", text: `Fornecedor "${supplier.name}" arquivado.` });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Fornecedores"
        description="Cadastro de fornecedores para contas a pagar, chave PIX e categoria padrão no DRE."
        actions={
          <Button onClick={openCreate}>
            <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
            Novo fornecedor
          </Button>
        }
      />

      {feedback ? (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-success/30 bg-success-soft text-success"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <Card>
        <CardContent className="pt-6 space-y-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              applyFilters(searchText, personFilter);
            }}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <SearchIcon
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Buscar por nome, razão social ou CPF/CNPJ..."
                className="pl-9"
              />
            </div>

            <Select
              value={personFilter}
              onValueChange={(value) => {
                setPersonFilter(value);
                applyFilters(searchText, value);
              }}
            >
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Tipo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os tipos</SelectItem>
                <SelectItem value="organization">Pessoa Jurídica</SelectItem>
                <SelectItem value="individual">Pessoa Física</SelectItem>
              </SelectContent>
            </Select>

            <Button type="submit" variant="outline">
              Filtrar
            </Button>
          </form>

          {suppliers.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
              <TruckIcon className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">Nenhum fornecedor cadastrado</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Cadastre seus fornecedores para agilizar o lançamento de contas a pagar e o DRE.
              </p>
              <Button className="mt-4" size="sm" onClick={openCreate}>
                <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
                Cadastrar primeiro fornecedor
              </Button>
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fornecedor</TableHead>
                    <TableHead>Documento</TableHead>
                    <TableHead>Categoria padrão</TableHead>
                    <TableHead>PIX / Contato</TableHead>
                    <TableHead className="w-28 text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliers.map((supplier) => {
                    const category = supplier.defaultCategoryId
                      ? categoryById.get(supplier.defaultCategoryId)
                      : null;

                    return (
                      <TableRow key={supplier.id}>
                        <TableCell>
                          <div className="font-medium text-foreground">{supplier.name}</div>
                          {supplier.legalName && supplier.legalName !== supplier.name ? (
                            <div className="text-xs text-muted-foreground">{supplier.legalName}</div>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <div className="font-mono text-xs text-foreground">
                            {supplier.document
                              ? formatDocument(supplier.document, supplier.personType)
                              : "—"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {supplierPersonTypeLabels[supplier.personType]}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {category
                            ? `${category.code ? `${category.code} · ` : ""}${category.name}`
                            : "—"}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {supplier.pixKey ? (
                            <div className="truncate max-w-52 font-mono text-foreground">
                              PIX: {supplier.pixKey}
                            </div>
                          ) : null}
                          {supplier.email ? <div>{supplier.email}</div> : null}
                          {supplier.phone ? <div>{formatPhone(supplier.phone)}</div> : null}
                          {!supplier.pixKey && !supplier.email && !supplier.phone ? "—" : null}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Editar fornecedor"
                              onClick={() => openEdit(supplier)}
                            >
                              <PencilIcon className="size-4" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Arquivar fornecedor"
                              disabled={isPending}
                              onClick={() => handleArchive(supplier)}
                            >
                              <Trash2Icon className="size-4 text-destructive" aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            {total} {total === 1 ? "fornecedor encontrado" : "fornecedores encontrados"}
          </p>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Editar fornecedor" : "Novo fornecedor"}
            </DialogTitle>
            <DialogDescription>
              Vincule uma categoria de despesa padrão e a chave PIX para agilizar seus pagamentos.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {formState.errors?.form ? (
              <p className="text-sm text-destructive">{formState.errors.form.join(", ")}</p>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="supplier-name">Nome / Fantasia *</Label>
                <Input
                  id="supplier-name"
                  required
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                />
                {formState.errors?.name ? (
                  <p className="text-xs text-destructive">{formState.errors.name.join(", ")}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplier-type">Tipo</Label>
                <Select
                  value={values.personType}
                  onValueChange={(value: "individual" | "organization") =>
                    setValues((v) => ({ ...v, personType: value }))
                  }
                >
                  <SelectTrigger id="supplier-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="organization">Pessoa Jurídica</SelectItem>
                    <SelectItem value="individual">Pessoa Física</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplier-doc">
                  {values.personType === "individual" ? "CPF" : "CNPJ"}
                </Label>
                <Input
                  id="supplier-doc"
                  value={values.document}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      document: formatDocument(e.target.value, v.personType),
                    }))
                  }
                  placeholder={
                    values.personType === "individual" ? "000.000.000-00" : "00.000.000/0000-00"
                  }
                />
                {formState.errors?.document ? (
                  <p className="text-xs text-destructive">{formState.errors.document.join(", ")}</p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="supplier-legal">Razão social (opcional)</Label>
                <Input
                  id="supplier-legal"
                  value={values.legalName}
                  onChange={(e) => setValues((v) => ({ ...v, legalName: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplier-email">E-mail</Label>
                <Input
                  id="supplier-email"
                  type="email"
                  value={values.email}
                  onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
                />
                {formState.errors?.email ? (
                  <p className="text-xs text-destructive">{formState.errors.email.join(", ")}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplier-phone">Telefone</Label>
                <Input
                  id="supplier-phone"
                  value={values.phone}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, phone: formatPhone(e.target.value) }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplier-category">Categoria padrão (DRE)</Label>
                <Select
                  value={values.defaultCategoryId || "none"}
                  onValueChange={(value) =>
                    setValues((v) => ({ ...v, defaultCategoryId: value === "none" ? "" : value }))
                  }
                >
                  <SelectTrigger id="supplier-category">
                    <SelectValue placeholder="Sem categoria padrão" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem categoria padrão</SelectItem>
                    {expenseCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.code ? `${cat.code} · ` : ""}
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplier-pix">Chave PIX</Label>
                <Input
                  id="supplier-pix"
                  value={values.pixKey}
                  onChange={(e) => setValues((v) => ({ ...v, pixKey: e.target.value }))}
                  placeholder="CNPJ, e-mail, telefone ou chave aleatória"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="supplier-notes">Observações</Label>
                <Input
                  id="supplier-notes"
                  value={values.notes}
                  onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : editingId ? "Salvar alterações" : "Cadastrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
