"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ActivityIcon,
  AlertTriangleIcon,
  BriefcaseIcon,
  Building2Icon,
  LogInIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";

import { actAsCompanyFormAction } from "@/actions/companies";
import { PageHeader } from "@/components/page-header";
import { CompanyMembersDialog } from "@/components/platform/company-members-dialog";
import { CreateCompanyDialog } from "@/components/platform/create-company-dialog";
import { DeleteCompanyDialog } from "@/components/platform/delete-company-dialog";
import { EditCompanyDialog } from "@/components/platform/edit-company-dialog";
import { hasCompanyActivity, type PlatformCompanyRow } from "@/components/platform/types";
import { InviteModal } from "@/components/team/invite-modal";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { detectDuplicateCompanyIds } from "@/lib/company-duplicates";
import { formatCnpj } from "@/lib/format-document";
import { digitsOnly } from "@/lib/validate-document";

type PlatformCompaniesPanelProps = {
  companies: PlatformCompanyRow[];
};

type ActivityFilter = "all" | "active" | "empty" | "duplicates";
type SortOrder = "recent" | "oldest" | "name" | "clients";

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" });
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function getCompanyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "EM";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function PlatformCompaniesPanel({ companies }: PlatformCompaniesPanelProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("recent");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  // Dialog states (single instance per dialog for optimal render performance)
  const [createOpen, setCreateOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<PlatformCompanyRow | null>(null);
  const [deletingCompany, setDeletingCompany] = useState<PlatformCompanyRow | null>(null);
  const [membersCompany, setMembersCompany] = useState<PlatformCompanyRow | null>(null);
  const [invitingCompany, setInvitingCompany] = useState<PlatformCompanyRow | null>(null);

  const headerActions = useMemo(
    () => (
      <Button size="sm" onClick={() => setCreateOpen(true)}>
        <PlusIcon className="size-4" aria-hidden="true" />
        Nova empresa
      </Button>
    ),
    [],
  );

  const duplicateIds = useMemo(() => detectDuplicateCompanyIds(companies), [companies]);

  const effectiveFilter: ActivityFilter =
    filter === "duplicates" && duplicateIds.size === 0 ? "all" : filter;

  const stats = useMemo(() => {
    let activeCount = 0;
    let emptyCount = 0;
    let totalMembers = 0;
    let totalPendingInvites = 0;
    let totalClients = 0;
    let totalContracts = 0;

    for (const company of companies) {
      if (hasCompanyActivity(company)) activeCount += 1;
      else emptyCount += 1;

      totalMembers += company.membersCount;
      totalPendingInvites += company.pendingInvitesCount;
      totalClients += company.clientsCount;
      totalContracts += company.contractsCount;
    }

    return {
      total: companies.length,
      activeCount,
      emptyCount,
      totalMembers,
      totalPendingInvites,
      totalClients,
      totalContracts,
    };
  }, [companies]);

  const duplicateNamesPreview = useMemo(() => {
    if (duplicateIds.size === 0) return "";
    const names = companies
      .filter((company) => duplicateIds.has(company.id))
      .map((company) => company.name);
    return names.slice(0, 4).join(", ") + (names.length > 4 ? ` (+${names.length - 4})` : "");
  }, [companies, duplicateIds]);

  const filteredCompanies = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase();
    const queryDigits = digitsOnly(query);

    const matching = companies.filter((company) => {
      if (effectiveFilter === "active" && !hasCompanyActivity(company)) return false;
      if (effectiveFilter === "empty" && hasCompanyActivity(company)) return false;
      if (effectiveFilter === "duplicates" && !duplicateIds.has(company.id)) return false;

      if (!query) return true;

      if (company.name.toLowerCase().includes(query)) return true;
      if (company.slug.toLowerCase().includes(query)) return true;
      if (company.legalName?.toLowerCase().includes(query)) return true;
      if (company.email?.toLowerCase().includes(query)) return true;
      if (queryDigits.length >= 2 && company.document?.includes(queryDigits)) return true;

      return false;
    });

    return matching.toSorted((a, b) => {
      switch (sortOrder) {
        case "oldest":
          return a.createdAt.localeCompare(b.createdAt);
        case "name":
          return a.name.localeCompare(b.name, "pt-BR");
        case "clients":
          if (b.clientsCount !== a.clientsCount) return b.clientsCount - a.clientsCount;
          if (b.contractsCount !== a.contractsCount) return b.contractsCount - a.contractsCount;
          return a.name.localeCompare(b.name, "pt-BR");
        case "recent":
        default:
          return b.createdAt.localeCompare(a.createdAt);
      }
    });
  }, [companies, deferredSearch, effectiveFilter, sortOrder, duplicateIds]);

  function handleMutationSuccess(message: string) {
    setFeedback({ kind: "success", text: message });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Empresas"
        description="Gerencie empresas cadastradas, acessos e entre no modo suporte quando necessário."
        actions={headerActions}
      />

      {feedback ? (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-success/30 bg-success-soft text-success"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          <span>{feedback.text}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Fechar aviso"
            onClick={() => setFeedback(null)}
          >
            <XIcon className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {duplicateIds.size > 0 ? (
        <div className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm">
            <AlertTriangleIcon
              className="mt-0.5 size-4 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-foreground">
                Possível duplicidade detectada ({duplicateIds.size} cadastros)
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Empresas com nome, slug base ou CNPJ semelhante:{" "}
                <span className="font-medium text-foreground">{duplicateNamesPreview}</span>.
                Compare a coluna <strong>Movimentação</strong> antes de excluir o cadastro excedente.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 bg-background"
            onClick={() =>
              setFilter((prev) => (prev === "duplicates" ? "all" : "duplicates"))
            }
          >
            {effectiveFilter === "duplicates" ? "Mostrar todas" : "Filtrar duplicadas"}
          </Button>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="py-4">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Empresas</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
                {stats.total}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stats.emptyCount === 0
                  ? "Todas com movimento"
                  : `${stats.emptyCount} sem movimento`}
              </p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-navy">
              <Building2Icon className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Com atividade</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
                {stats.activeCount}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stats.total > 0
                  ? `${Math.round((stats.activeCount / stats.total) * 100)}% da base ativa`
                  : "Nenhuma cadastrada"}
              </p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-success-soft text-success">
              <ActivityIcon className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Usuários ativos</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
                {stats.totalMembers}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stats.totalPendingInvites > 0
                  ? `+${stats.totalPendingInvites} convite(s) pendente(s)`
                  : "Sem convites pendentes"}
              </p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-secondary text-navy">
              <UsersIcon className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card className="py-4">
          <CardContent className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Clientes na plataforma</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
                {stats.totalClients}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {stats.totalContracts} contrato(s) cadastrado(s)
              </p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-primary">
              <BriefcaseIcon className="size-4" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <SearchIcon
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, slug, razão social, CNPJ ou e-mail..."
                className="pl-9 pr-9"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={effectiveFilter}
                onValueChange={(value) => setFilter(value as ActivityFilter)}
              >
                <SelectTrigger className="w-48" aria-label="Filtrar empresas">
                  <SelectValue placeholder="Filtrar" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas ({stats.total})</SelectItem>
                  <SelectItem value="active">Com atividade ({stats.activeCount})</SelectItem>
                  <SelectItem value="empty">Sem movimento ({stats.emptyCount})</SelectItem>
                  {duplicateIds.size > 0 ? (
                    <SelectItem value="duplicates">
                      Possíveis duplicadas ({duplicateIds.size})
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>

              <Select
                value={sortOrder}
                onValueChange={(value) => setSortOrder(value as SortOrder)}
              >
                <SelectTrigger className="w-44" aria-label="Ordenar empresas">
                  <SelectValue placeholder="Ordenar por" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Mais recentes</SelectItem>
                  <SelectItem value="oldest">Mais antigas</SelectItem>
                  <SelectItem value="name">Nome (A–Z)</SelectItem>
                  <SelectItem value="clients">Mais clientes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {companies.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
              <Building2Icon className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">Nenhuma empresa cadastrada</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Cadastre a primeira empresa para começar a gerenciar clientes e acessos.
              </p>
              <Button className="mt-4" size="sm" onClick={() => setCreateOpen(true)}>
                <PlusIcon className="size-4" aria-hidden="true" />
                Nova empresa
              </Button>
            </div>
          ) : filteredCompanies.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                Nenhuma empresa corresponde aos filtros aplicados
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                Limpar filtros
              </Button>
            </div>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Empresa
                    </TableHead>
                    <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Acessos
                    </TableHead>
                    <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Movimentação
                    </TableHead>
                    <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Cadastro
                    </TableHead>
                    <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
                      Ações
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCompanies.map((company) => {
                    const isDuplicate = duplicateIds.has(company.id);
                    const isActive = hasCompanyActivity(company);
                    const createdDate = new Date(company.createdAt);

                    return (
                      <TableRow key={company.id}>
                        <TableCell className="py-3">
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-accent text-xs font-semibold text-navy">
                              {company.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={company.logoUrl}
                                  alt={company.name}
                                  className="size-full object-cover"
                                />
                              ) : (
                                getCompanyInitials(company.name)
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-foreground">{company.name}</span>
                                {isDuplicate ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">
                                    <AlertTriangleIcon className="size-3" aria-hidden="true" />
                                    Possível duplicada
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                <span className="font-mono">{company.slug}</span>
                                {company.document ? (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono">
                                      {formatCnpj(company.document)}
                                    </span>
                                  </>
                                ) : null}
                              </div>
                              {company.legalName && company.legalName !== company.name ? (
                                <p className="mt-0.5 truncate max-w-xs text-xs text-muted-foreground">
                                  {company.legalName}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="py-3">
                          <div className="flex flex-col items-start gap-1">
                            <span className="text-sm font-medium text-foreground">
                              {company.membersCount}{" "}
                              <span className="font-normal text-muted-foreground">
                                {company.membersCount === 1 ? "membro" : "membros"}
                              </span>
                            </span>
                            {company.pendingInvitesCount > 0 ? (
                              <span className="inline-flex items-center rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                                +{company.pendingInvitesCount}{" "}
                                {company.pendingInvitesCount === 1 ? "convite" : "convites"}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>

                        <TableCell className="py-3">
                          {isActive ? (
                            <div className="space-y-0.5 text-xs">
                              <p className="text-foreground">
                                <span className="font-medium">{company.clientsCount}</span>{" "}
                                {company.clientsCount === 1 ? "cliente" : "clientes"}{" "}
                                <span className="text-muted-foreground">·</span>{" "}
                                <span className="font-medium">{company.contractsCount}</span>{" "}
                                {company.contractsCount === 1 ? "contrato" : "contratos"}
                              </p>
                              <p className="text-muted-foreground">
                                {company.receivablesCount}{" "}
                                {company.receivablesCount === 1 ? "cobrança" : "cobranças"} ·{" "}
                                {company.serviceInvoicesCount} NFS-e
                              </p>
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                              Sem movimento
                            </span>
                          )}
                        </TableCell>

                        <TableCell
                          className="py-3 text-xs text-muted-foreground whitespace-nowrap"
                          title={DATE_TIME_FORMATTER.format(createdDate)}
                        >
                          {SHORT_DATE_FORMATTER.format(createdDate)}
                        </TableCell>

                        <TableCell className="py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <form action={actAsCompanyFormAction}>
                              <input type="hidden" name="companyId" value={company.id} />
                              <Button variant="outline" size="sm" type="submit" className="gap-1.5">
                                <LogInIcon className="size-3.5" aria-hidden="true" />
                                Agir como
                              </Button>
                            </form>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => setMembersCompany(company)}
                            >
                              <UsersIcon className="size-3.5" aria-hidden="true" />
                              Usuários
                            </Button>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              title="Convidar usuário"
                              aria-label={`Convidar usuário para ${company.name}`}
                              onClick={() => setInvitingCompany(company)}
                            >
                              <UserPlusIcon className="size-4" aria-hidden="true" />
                            </Button>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              title="Editar empresa"
                              aria-label={`Editar ${company.name}`}
                              onClick={() => setEditingCompany(company)}
                            >
                              <PencilIcon className="size-4" aria-hidden="true" />
                            </Button>

                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              title="Excluir empresa"
                              aria-label={`Excluir ${company.name}`}
                              onClick={() => setDeletingCompany(company)}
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
            Exibindo {filteredCompanies.length} de {companies.length}{" "}
            {companies.length === 1 ? "empresa" : "empresas"}
          </p>
        </CardContent>
      </Card>

      <CreateCompanyDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        existingCompanies={companies}
        onCreated={handleMutationSuccess}
      />

      <EditCompanyDialog
        company={editingCompany}
        open={Boolean(editingCompany)}
        onOpenChange={(open) => {
          if (!open) setEditingCompany(null);
        }}
        existingCompanies={companies}
        onUpdated={handleMutationSuccess}
      />

      <DeleteCompanyDialog
        company={deletingCompany}
        open={Boolean(deletingCompany)}
        onOpenChange={(open) => {
          if (!open) setDeletingCompany(null);
        }}
        onDeleted={handleMutationSuccess}
      />

      <CompanyMembersDialog
        company={membersCompany}
        open={Boolean(membersCompany)}
        onOpenChange={(open) => {
          if (!open) setMembersCompany(null);
        }}
        onChanged={() => router.refresh()}
      />

      <InviteModal
        companyId={invitingCompany?.id}
        companyName={invitingCompany?.name}
        open={Boolean(invitingCompany)}
        onOpenChange={(open) => {
          if (!open) setInvitingCompany(null);
        }}
        showTrigger={false}
        onSuccess={() => router.refresh()}
      />
    </div>
  );
}
