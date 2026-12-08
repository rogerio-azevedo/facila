"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertTriangleIcon, ShieldCheckIcon, Trash2Icon } from "lucide-react";

import {
  deleteCompanyAction,
  getCompanyDeletionSummaryAction,
  type CompanyDeletionSummary,
} from "@/actions/companies";
import type { PlatformCompanyRow } from "@/components/platform/types";
import { Button } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { formatCnpj } from "@/lib/format-document";

type DeleteCompanyDialogProps = {
  company: PlatformCompanyRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: (message: string) => void;
};

const OPERATIONAL_ITEMS: Array<{
  key: keyof CompanyDeletionSummary;
  label: string;
}> = [
  { key: "clients", label: "Clientes" },
  { key: "contracts", label: "Contratos" },
  { key: "accountsReceivable", label: "Contas a receber" },
  { key: "accountsPayable", label: "Contas a pagar" },
  { key: "serviceInvoices", label: "Notas fiscais (NFS-e)" },
  { key: "issuers", label: "Emissores" },
  { key: "bankAccounts", label: "Contas bancárias" },
  { key: "suppliers", label: "Fornecedores" },
];

type SummaryLoadState = {
  loadedForId: string | null;
  summary: CompanyDeletionSummary | null;
  loadError: string | null;
};

type DeleteCompanyFormProps = {
  company: PlatformCompanyRow;
  onCancel: () => void;
  onDeleted: (message: string) => void;
};

function DeleteCompanyForm({ company, onCancel, onDeleted }: DeleteCompanyFormProps) {
  const [summaryState, setSummaryState] = useState<SummaryLoadState>({
    loadedForId: null,
    summary: null,
    loadError: null,
  });
  const [confirmSlug, setConfirmSlug] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;

    getCompanyDeletionSummaryAction(company.id)
      .then((res) => {
        if (cancelled) return;
        if (res.success) {
          setSummaryState({ loadedForId: company.id, summary: res.summary, loadError: null });
        } else {
          setSummaryState({ loadedForId: company.id, summary: null, loadError: res.error });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSummaryState({
            loadedForId: company.id,
            summary: null,
            loadError: "Não foi possível carregar o resumo de dados da empresa.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [company.id]);

  const loadingSummary = summaryState.loadedForId !== company.id;
  const summary = loadingSummary ? null : summaryState.summary;
  const error = submitError ?? (loadingSummary ? null : summaryState.loadError);

  const nonZeroOperational = summary
    ? OPERATIONAL_ITEMS.filter((item) => summary[item.key] > 0)
    : [];
  const hasOperationalData = nonZeroOperational.length > 0;
  const slugMatches = confirmSlug.trim().toLowerCase() === company.slug.toLowerCase();

  function handleConfirmDelete(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!slugMatches) return;
    setSubmitError(null);

    startTransition(async () => {
      try {
        const result = await deleteCompanyAction({
          companyId: company.id,
          confirmSlug: confirmSlug.trim().toLowerCase(),
        });

        if (result.errors) {
          const message =
            result.errors.confirmSlug?.[0] ??
            result.errors.form?.[0] ??
            "Não foi possível excluir a empresa.";
          setSubmitError(message);
          return;
        }

        onDeleted(`Empresa "${company.name}" excluída permanentemente.`);
      } catch {
        setSubmitError("Erro inesperado ao excluir a empresa. Tente novamente.");
      }
    });
  }

  return (
    <form onSubmit={handleConfirmDelete} className="space-y-4 pt-1">
      <div className="rounded-lg border bg-muted/40 p-3 space-y-1">
        <p className="text-sm font-semibold text-foreground">{company.name}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="font-mono text-foreground">{company.slug}</span>
          {company.document ? <span>CNPJ {formatCnpj(company.document)}</span> : null}
          <span>
            Criada em{" "}
            {new Intl.DateTimeFormat("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            }).format(new Date(company.createdAt))}
          </span>
        </div>
      </div>

      {loadingSummary ? (
        <div className="space-y-2 rounded-lg border p-3">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : summary ? (
        hasOperationalData ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3.5 space-y-2.5">
            <div className="flex items-start gap-2 text-destructive">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <div className="text-xs">
                <p className="font-semibold">
                  Atenção: esta empresa possui registros operacionais ativos
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  Todos os dados e arquivos abaixo serão apagados permanentemente:
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              {nonZeroOperational.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded bg-background px-2.5 py-1.5 border"
                >
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="font-semibold text-foreground">{summary[item.key]}</span>
                </div>
              ))}
              {summary.members > 0 ? (
                <div className="flex items-center justify-between rounded bg-background px-2.5 py-1.5 border">
                  <span className="text-muted-foreground">Vínculos de usuários</span>
                  <span className="font-semibold text-foreground">{summary.members}</span>
                </div>
              ) : null}
              {summary.pendingInvitations > 0 ? (
                <div className="flex items-center justify-between rounded bg-background px-2.5 py-1.5 border">
                  <span className="text-muted-foreground">Convites pendentes</span>
                  <span className="font-semibold text-foreground">
                    {summary.pendingInvitations}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-success/30 bg-success-soft p-3.5 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-success">
              <ShieldCheckIcon className="size-4" aria-hidden="true" />
              Empresa sem movimentação operacional
            </div>
            <p className="text-muted-foreground">
              Nenhum cliente, contrato, nota fiscal ou lançamento financeiro foi encontrado.
              {summary.members > 0 || summary.pendingInvitations > 0
                ? ` Serão removidos apenas ${summary.members} vínculo(s) de usuário e ${summary.pendingInvitations} convite(s) pendente(s) (as contas dos usuários em si permanecem preservadas).`
                : " Seguro para limpeza de cadastro duplicado ou teste."}
            </p>
          </div>
        )
      ) : null}

      <div className="space-y-1.5">
        <Label htmlFor="delete-confirm-slug">
          Para confirmar, digite o slug{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
            {company.slug}
          </code>
        </Label>
        <Input
          id="delete-confirm-slug"
          value={confirmSlug}
          onChange={(e) => setConfirmSlug(e.target.value)}
          placeholder={company.slug}
          className="font-mono text-sm"
          autoComplete="off"
          disabled={isPending || loadingSummary}
        />
      </div>

      {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={!slugMatches || loadingSummary || isPending}
          className="bg-destructive text-primary-foreground hover:bg-destructive/90"
        >
          {isPending ? "Excluindo..." : "Excluir permanentemente"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteCompanyDialog({
  company,
  open,
  onOpenChange,
  onDeleted,
}: DeleteCompanyDialogProps) {
  if (!company) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2Icon className="size-5" aria-hidden="true" />
            Excluir empresa
          </DialogTitle>
          <DialogDescription>
            Esta ação é irreversível e remove permanentemente a empresa e todos os seus dados vinculados.
          </DialogDescription>
        </DialogHeader>

        <DeleteCompanyForm
          key={company.id}
          company={company}
          onCancel={() => onOpenChange(false)}
          onDeleted={(message) => {
            onOpenChange(false);
            onDeleted(message);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
