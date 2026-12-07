"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AlertTriangle } from "lucide-react";

import { generateBatchBillingAction } from "@/actions/billing-runs";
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
import { formatCompetenceLabel } from "@/lib/billing";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { appendReturnTo } from "@/lib/return-to";
import type { BatchBillingPreviewItem } from "@/modules/billing/preview";
import {
  batchBillingPreviewStatusLabels,
  batchBillingWarningLabels,
  type BatchBillingPreviewStatus,
  type BillingRunFormState,
} from "@/schemas/billing-runs";
import { BILLING_CYCLE_LABELS } from "@/schemas/contracts";

type BatchBillingPanelProps = {
  initialCompetenceMonth: string;
  initialDueDay?: number;
  initialOnlyBatchEnabled: boolean;
  availableDueDays: number[];
  initialPreview: {
    items: BatchBillingPreviewItem[];
    readyCount: number;
    readyTotalAmount: number;
    warningCount: number;
  };
};

const statusPillStyles: Record<BatchBillingPreviewStatus, string> = {
  ready: "bg-success-soft text-success",
  already_exists: "bg-primary/10 text-primary",
  out_of_term: "bg-muted text-muted-foreground",
  cycle_not_due: "bg-muted text-muted-foreground",
  client_batch_disabled: "bg-warning-soft text-warning",
};

function buildBillingUrl(params: {
  competenceMonth: string;
  dueDay?: number;
  onlyBatchEnabled: boolean;
}) {
  const search = new URLSearchParams();
  search.set("competenceMonth", params.competenceMonth);
  if (params.dueDay) {
    search.set("dueDay", String(params.dueDay));
  }
  if (!params.onlyBatchEnabled) {
    search.set("onlyBatchEnabled", "false");
  }
  return `/billing?${search.toString()}`;
}

export function BatchBillingPanel({
  initialCompetenceMonth,
  initialDueDay,
  initialOnlyBatchEnabled,
  availableDueDays,
  initialPreview,
}: BatchBillingPanelProps) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    return new Set(
      initialPreview.items
        .filter((item) => item.status === "ready")
        .map((item) => item.contractId),
    );
  });
  const [showConfirm, setShowConfirm] = useState(false);
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<BillingRunFormState>({});
  const [isPending, startTransition] = useTransition();

  const readyItems = useMemo(
    () => initialPreview.items.filter((item) => item.status === "ready"),
    [initialPreview.items],
  );

  const selectedReadyItems = useMemo(
    () => readyItems.filter((item) => selectedIds.has(item.contractId)),
    [readyItems, selectedIds],
  );

  const selectedTotal = selectedReadyItems.reduce(
    (sum, item) => sum + Number(item.amount),
    0,
  );

  const selectedWithWarningsCount = selectedReadyItems.filter(
    (item) => item.warnings.length > 0,
  ).length;

  const allReadySelected =
    readyItems.length > 0 && readyItems.every((item) => selectedIds.has(item.contractId));
  const someReadySelected = readyItems.some((item) => selectedIds.has(item.contractId));

  const navigateWithFilters = (next: {
    competenceMonth?: string;
    dueDay?: number | undefined;
    onlyBatchEnabled?: boolean;
  }) => {
    const competenceMonth = next.competenceMonth ?? initialCompetenceMonth;
    const dueDay = "dueDay" in next ? next.dueDay : initialDueDay;
    const onlyBatchEnabled = next.onlyBatchEnabled ?? initialOnlyBatchEnabled;

    router.replace(buildBillingUrl({ competenceMonth, dueDay, onlyBatchEnabled }));
  };

  const toggleSelection = (contractId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(contractId);
      } else {
        next.delete(contractId);
      }
      return next;
    });
  };

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(readyItems.map((item) => item.contractId)));
      return;
    }

    setSelectedIds(new Set());
  };

  const handleGenerate = () => {
    startTransition(async () => {
      const result = await generateBatchBillingAction({
        competenceMonth: initialCompetenceMonth,
        contractIds: [...selectedIds],
        dueDay: initialDueDay,
        onlyBatchEnabledClients: initialOnlyBatchEnabled,
        notes,
      });

      if (!result.success) {
        setState(result);
        setShowConfirm(false);
        return;
      }

      setShowConfirm(false);
      router.push(`/billing/${result.billingRunId}`);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            type="month"
            value={initialCompetenceMonth}
            onChange={(event) => {
              if (event.target.value) {
                navigateWithFilters({ competenceMonth: event.target.value });
              }
            }}
            className="w-full sm:w-44"
            aria-label="Competência"
          />

          <Select
            value={initialDueDay ? String(initialDueDay) : "all"}
            onValueChange={(value) =>
              navigateWithFilters({
                dueDay: value === "all" ? undefined : Number(value),
              })
            }
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="Dia de vencimento">
              <SelectValue placeholder="Todos os dias" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os vencimentos</SelectItem>
              {availableDueDays.map((day) => (
                <SelectItem key={day} value={String(day)}>
                  Vencimento dia {day}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={initialOnlyBatchEnabled}
              onChange={(event) =>
                navigateWithFilters({ onlyBatchEnabled: event.target.checked })
              }
            />
            <span>Somente clientes habilitados para lote</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              {selectedReadyItems.length}/{initialPreview.readyCount}
            </span>{" "}
            selecionados ·{" "}
            <span className="font-medium text-foreground tabular-nums">
              {formatCurrency(selectedTotal)}
            </span>
          </div>

          <Button
            disabled={selectedReadyItems.length === 0 || isPending}
            onClick={() => setShowConfirm(true)}
            className="shrink-0"
          >
            Gerar contas a receber
          </Button>
        </div>
      </div>

      {initialPreview.warningCount > 0 ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft/50 px-4 py-3 text-sm text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>{initialPreview.warningCount} contrato(s) pronto(s)</strong> possuem
            alertas pré-voo (cadastro fiscal, e-mail de cobrança ou conta bancária). Você pode
            gerar os títulos agora e complementar o cadastro antes de emitir NFS-e ou boletos.
          </p>
        </div>
      ) : null}

      {state.errors?.form ? (
        <p className="text-sm text-destructive">{state.errors.form.join(", ")}</p>
      ) : null}

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 w-10 py-2">
                {readyItems.length > 0 ? (
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={allReadySelected}
                    ref={(element) => {
                      if (element) {
                        element.indeterminate = someReadySelected && !allReadySelected;
                      }
                    }}
                    onChange={(event) => toggleSelectAll(event.target.checked)}
                    aria-label="Selecionar todos os contratos prontos"
                  />
                ) : null}
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Cliente
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Contrato / Ciclo
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Valor
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Vencimento
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Status / Alertas pré-voo
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialPreview.items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="h-16 text-center text-muted-foreground">
                  Nenhum contrato ativo encontrado para o filtro selecionado
                </TableCell>
              </TableRow>
            ) : (
              initialPreview.items.map((item) => (
                <TableRow key={item.contractId}>
                  <TableCell className="py-2">
                    {item.status === "ready" ? (
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={selectedIds.has(item.contractId)}
                        onChange={(event) =>
                          toggleSelection(item.contractId, event.target.checked)
                        }
                        aria-label={`Selecionar ${item.contractName}`}
                      />
                    ) : null}
                  </TableCell>
                  <TableCell className="py-2 font-medium">{item.clientName}</TableCell>
                  <TableCell className="py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={appendReturnTo(`/contracts/${item.contractId}`, "/billing")}
                        className="hover:underline"
                      >
                        {item.contractName}
                      </Link>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {BILLING_CYCLE_LABELS[item.billingCycle]}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="py-2 tabular-nums">
                    {formatCurrency(item.amount)}
                  </TableCell>
                  <TableCell className="py-2">{formatDate(item.dueDate)}</TableCell>
                  <TableCell className="py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusPillStyles[item.status]}`}
                      >
                        {batchBillingPreviewStatusLabels[item.status]}
                      </span>
                      {item.existingAccountReceivableId ? (
                        <Link
                          href={appendReturnTo(
                            `/accounts-receivable/${item.existingAccountReceivableId}`,
                            "/billing",
                          )}
                          className="text-xs text-primary hover:underline"
                        >
                          Ver título
                        </Link>
                      ) : null}
                    </div>
                    {item.skipReason ? (
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {item.skipReason}
                      </span>
                    ) : null}
                    {item.status === "ready" && item.warnings.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {item.warnings.map((code) => (
                          <span
                            key={code}
                            className="inline-flex items-center rounded bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning"
                          >
                            {batchBillingWarningLabels[code]}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={showConfirm} onOpenChange={setShowConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar geração do lote</DialogTitle>
            <DialogDescription>
              Gerar {selectedReadyItems.length} conta(s) a receber totalizando{" "}
              {formatCurrency(selectedTotal)} para{" "}
              {formatCompetenceLabel(initialCompetenceMonth)}?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {selectedWithWarningsCount > 0 ? (
              <p className="rounded-md border border-warning/30 bg-warning-soft/50 px-3 py-2 text-xs text-warning">
                Atenção: {selectedWithWarningsCount} contrato(s) selecionado(s) possuem
                pendências pré-voo. Os títulos serão criados normalmente, mas revise os
                cadastros antes da etapa de NFS-e / boleto.
              </p>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="batch-notes">Observação do lote (opcional)</Label>
              <Input
                id="batch-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ex.: Fechamento mensal dia 10"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfirm(false)}>
              Cancelar
            </Button>
            <Button onClick={handleGenerate} disabled={isPending}>
              {isPending ? "Gerando..." : "Confirmar e gerar lote"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
