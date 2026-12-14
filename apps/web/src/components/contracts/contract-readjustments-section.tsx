"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FilePlus2, History, Plus, TrendingUp, Undo2 } from "lucide-react";

import {
  applyContractReadjustmentAction,
  deleteContractReadjustmentAction,
} from "@/actions/contract-readjustments";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  calculateAccumulatedReadjustment,
  calculateContractReadjustment,
  compareCalendarDatesUtc,
  suggestNextReadjustmentDate,
} from "@/lib/billing";
import { formatCurrency, formatDate, toDateInputValue } from "@/lib/format-currency";
import type { ContractReadjustmentFormState } from "@/schemas/contract-readjustments";
import { READJUSTMENT_INDEX_LABELS } from "@/schemas/contracts";

export type ContractReadjustmentRow = {
  id: string;
  previousAmount: string;
  newAmount: string;
  percentApplied: string;
  indexUsed: "IPCA" | "IGPM" | "INPC" | "FIXED";
  effectiveDate: Date;
  notes: string | null;
  createdAt: Date;
};

type ContractReadjustmentsSectionProps = {
  contractId: string;
  originalAmount: string;
  currentAmount: string;
  startDate: Date;
  defaultIndex?: "IPCA" | "IGPM" | "INPC" | "FIXED" | null;
  readjustmentMonth?: number | null;
  lastReadjustedAt: Date | null;
  readjustments: ContractReadjustmentRow[];
  defaultHistoryOpen?: boolean;
};

const INDEX_CHOICES = [
  { value: "IPCA", label: "IPCA" },
  { value: "IGPM", label: "IGPM" },
  { value: "INPC", label: "INPC" },
  { value: "FIXED", label: "Fixo / Manual" },
] as const;

function computeInitialEffectiveDate(params: {
  startDate: Date;
  lastReadjustedAt: Date | null;
  readjustmentMonth?: number | null;
}): string {
  const today = new Date();
  const baseDate = params.lastReadjustedAt ?? params.startDate;
  const nextAnnual = suggestNextReadjustmentDate({
    baseDate,
    readjustmentMonth: params.readjustmentMonth,
  });

  if (compareCalendarDatesUtc(nextAnnual, today) <= 0) {
    return toDateInputValue(nextAnnual);
  }

  if (compareCalendarDatesUtc(today, baseDate) >= 0) {
    return toDateInputValue(today);
  }

  return toDateInputValue(baseDate);
}

export function ContractReadjustmentsSection({
  contractId,
  originalAmount,
  currentAmount,
  startDate,
  defaultIndex,
  readjustmentMonth,
  lastReadjustedAt,
  readjustments,
  defaultHistoryOpen = false,
}: ContractReadjustmentsSectionProps) {
  const router = useRouter();
  const [historyOpen, setHistoryOpen] = useState(defaultHistoryOpen);
  const [applyOpen, setApplyOpen] = useState(false);

  const [activeBaseAmount, setActiveBaseAmount] = useState(currentAmount);
  const [mode, setMode] = useState<"percent" | "amount">("percent");
  const [percentApplied, setPercentApplied] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [indexUsed, setIndexUsed] = useState<"IPCA" | "IGPM" | "INPC" | "FIXED">(
    defaultIndex ?? "IPCA",
  );
  const [effectiveDate, setEffectiveDate] = useState(() =>
    computeInitialEffectiveDate({ startDate, lastReadjustedAt, readjustmentMonth }),
  );
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<ContractReadjustmentFormState>({});
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();

  const accumulated = calculateAccumulatedReadjustment({
    originalAmount: Number(originalAmount),
    currentAmount: Number(currentAmount),
  });
  const hasReadjustments = readjustments.length > 0;
  const baseNumber = Number(activeBaseAmount);

  let preview: { newAmount: number; percentApplied: number } | null = null;
  try {
    if (mode === "percent" && percentApplied.trim() !== "") {
      const pct = Number(percentApplied.replace(",", "."));
      if (Number.isFinite(pct) && pct > -100) {
        const res = calculateContractReadjustment({
          previousAmount: baseNumber,
          percentApplied: pct,
        });
        preview = { newAmount: res.newAmount, percentApplied: res.percentApplied };
      }
    } else if (mode === "amount" && newAmount.trim() !== "") {
      const amt = Number(newAmount.replace(",", "."));
      if (Number.isFinite(amt) && amt > 0) {
        const res = calculateContractReadjustment({
          previousAmount: baseNumber,
          newAmount: amt,
        });
        preview = { newAmount: res.newAmount, percentApplied: res.percentApplied };
      }
    }
  } catch {
    preview = null;
  }

  const openApplyDialog = () => {
    setActiveBaseAmount(currentAmount);
    setMode("percent");
    setPercentApplied("");
    setNewAmount("");
    setIndexUsed(defaultIndex ?? "IPCA");
    setEffectiveDate(
      computeInitialEffectiveDate({ startDate, lastReadjustedAt, readjustmentMonth }),
    );
    setNotes("");
    setState({});
    setSessionMessage(null);
    setApplyOpen(true);
  };

  const submitReadjustment = (keepOpenForNext: boolean) => {
    startTransition(async () => {
      setSessionMessage(null);
      const result = await applyContractReadjustmentAction({
        contractId,
        mode,
        percentApplied: mode === "percent" ? percentApplied : undefined,
        newAmount: mode === "amount" ? newAmount : undefined,
        indexUsed,
        effectiveDate,
        notes,
      });

      if (!result.success) {
        setState(result);
        return;
      }

      setState({});
      router.refresh();

      if (keepOpenForNext && result.newAmount) {
        const appliedDate = result.effectiveDate
          ? new Date(`${result.effectiveDate}T00:00:00.000Z`)
          : new Date();
        const nextDate = suggestNextReadjustmentDate({
          baseDate: appliedDate,
          readjustmentMonth,
        });
        setActiveBaseAmount(result.newAmount);
        setPercentApplied("");
        setNewAmount("");
        setNotes("");
        setEffectiveDate(toDateInputValue(nextDate));
        setSessionMessage(
          `Reajuste registrado! Novo valor base: ${formatCurrency(result.newAmount)}. Informe o próximo reajuste ou feche quando concluir.`,
        );
        return;
      }

      setApplyOpen(false);
    });
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitReadjustment(false);
  };

  const handleUndoLatest = (readjustmentId: string) => {
    if (
      !window.confirm(
        "Desfazer o reajuste mais recente e restaurar o valor anterior do contrato? Títulos já emitidos não serão alterados.",
      )
    ) {
      return;
    }

    setDeleteError(null);
    startDeleteTransition(async () => {
      const result = await deleteContractReadjustmentAction({
        contractId,
        readjustmentId,
      });

      if (!result.success) {
        setDeleteError(
          result.errors?.form?.[0] ?? "Não foi possível desfazer o reajuste.",
        );
        return;
      }

      router.refresh();
    });
  };

  const formatSignedPercent = (value: number) =>
    `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;

  const formatSignedCurrency = (value: number) =>
    `${value >= 0 ? "+" : "-"}${formatCurrency(Math.abs(value))}`;

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="size-4 text-primary" aria-hidden="true" />
              Valores e reajustes
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Acompanhe o valor original firmado, o valor reajustado usado no faturamento e todo o
              histórico de reajustes do contrato.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setDeleteError(null);
                setHistoryOpen(true);
              }}
            >
              <History className="mr-1.5 size-4" aria-hidden="true" />
              Mostrar histórico{hasReadjustments ? ` (${readjustments.length})` : ""}
            </Button>

            <Button type="button" size="sm" onClick={openApplyDialog}>
              <TrendingUp className="mr-1.5 size-4" aria-hidden="true" />
              Aplicar reajuste
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border bg-muted/30 p-3.5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Valor original
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatCurrency(originalAmount)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Início da vigência em {formatDate(startDate)}
              </p>
            </div>

            <div className="rounded-lg border border-primary/25 bg-accent/50 p-3.5">
              <p className="text-xs font-medium tracking-wide text-navy uppercase">
                Valor reajustado (atual)
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {formatCurrency(currentAmount)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {lastReadjustedAt
                  ? `Último reajuste em ${formatDate(lastReadjustedAt)}`
                  : "Sem reajustes aplicados (igual ao original)"}
              </p>
            </div>

            <div className="rounded-lg border bg-muted/30 p-3.5">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Variação acumulada
              </p>
              <div className="mt-1 flex items-baseline gap-2">
                <span
                  className={`text-xl font-semibold tabular-nums ${
                    hasReadjustments
                      ? accumulated.percentAccumulated >= 0
                        ? "text-primary"
                        : "text-destructive"
                      : "text-muted-foreground"
                  }`}
                >
                  {hasReadjustments
                    ? formatSignedPercent(accumulated.percentAccumulated)
                    : "0.00%"}
                </span>
                {hasReadjustments ? (
                  <span className="text-xs font-medium tabular-nums text-muted-foreground">
                    ({formatSignedCurrency(accumulated.differenceAmount)})
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {hasReadjustments
                  ? `${readjustments.length} ${
                      readjustments.length === 1
                        ? "reajuste registrado"
                        : "reajustes registrados"
                    }`
                  : "Lance reajustes históricos ou anuais"}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Modal: Histórico completo de reajustes */}
      <Dialog
        open={historyOpen}
        onOpenChange={(nextOpen) => {
          setHistoryOpen(nextOpen);
          if (!nextOpen) {
            setDeleteError(null);
          }
        }}
      >
        <DialogContent className="flex max-h-[85vh] max-w-4xl flex-col rounded-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="size-4 text-primary" aria-hidden="true" />
              Histórico de reajustes
            </DialogTitle>
            <DialogDescription>
              Linha do tempo completa desde o valor original do contrato até o valor reajustado
              atual.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-md border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">Valor original</p>
              <p className="font-semibold tabular-nums">{formatCurrency(originalAmount)}</p>
            </div>
            <div className="rounded-md border border-primary/25 bg-accent/50 px-3 py-2">
              <p className="text-xs text-navy">Valor reajustado (atual)</p>
              <p className="font-semibold tabular-nums">{formatCurrency(currentAmount)}</p>
            </div>
            <div className="rounded-md border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">Acumulado</p>
              <p className="font-semibold tabular-nums text-primary">
                {hasReadjustments
                  ? `${formatSignedPercent(accumulated.percentAccumulated)} (${formatSignedCurrency(accumulated.differenceAmount)})`
                  : "Sem reajustes"}
              </p>
            </div>
          </div>

          {deleteError ? (
            <p className="text-sm text-destructive">{deleteError}</p>
          ) : null}

          <div className="min-h-0 flex-1 overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Vigência
                  </TableHead>
                  <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Índice
                  </TableHead>
                  <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Anterior
                  </TableHead>
                  <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Percentual
                  </TableHead>
                  <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Novo valor
                  </TableHead>
                  <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Observações
                  </TableHead>
                  <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Ação
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {readjustments.map((row, index) => {
                  const pct = Number(row.percentApplied);
                  const isLatest = index === 0;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="py-2 whitespace-nowrap">
                        {formatDate(row.effectiveDate)}
                      </TableCell>
                      <TableCell className="py-2 whitespace-nowrap">
                        {READJUSTMENT_INDEX_LABELS[row.indexUsed]}
                      </TableCell>
                      <TableCell className="py-2 whitespace-nowrap tabular-nums text-muted-foreground">
                        {formatCurrency(row.previousAmount)}
                      </TableCell>
                      <TableCell className="py-2 whitespace-nowrap tabular-nums font-medium text-primary">
                        {formatSignedPercent(pct)}
                      </TableCell>
                      <TableCell className="py-2 whitespace-nowrap tabular-nums font-medium">
                        {formatCurrency(row.newAmount)}
                      </TableCell>
                      <TableCell className="py-2 text-sm text-muted-foreground">
                        {row.notes ?? "-"}
                      </TableCell>
                      <TableCell className="py-2 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <Button type="button" variant="outline" size="xs" asChild>
                            <Link
                              href={`/contracts/documents/new?contractId=${encodeURIComponent(contractId)}&readjustmentId=${encodeURIComponent(row.id)}&kind=addendum`}
                            >
                              <FilePlus2 className="mr-1 size-3.5" aria-hidden="true" />
                              Aditivo
                            </Link>
                          </Button>
                          {isLatest ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              disabled={isDeleting}
                              onClick={() => handleUndoLatest(row.id)}
                            >
                              <Undo2 className="mr-1 size-3.5" aria-hidden="true" />
                              {isDeleting ? "Desfazendo..." : "Desfazer"}
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}

                <TableRow className="bg-muted/30">
                  <TableCell className="py-2 whitespace-nowrap">
                    {formatDate(startDate)}
                  </TableCell>
                  <TableCell className="py-2 whitespace-nowrap">
                    <span className="inline-flex items-center rounded-full bg-sky/50 px-2 py-0.5 text-xs font-medium text-navy">
                      Original
                    </span>
                  </TableCell>
                  <TableCell className="py-2 text-muted-foreground">-</TableCell>
                  <TableCell className="py-2 text-muted-foreground">-</TableCell>
                  <TableCell className="py-2 whitespace-nowrap tabular-nums font-semibold">
                    {formatCurrency(originalAmount)}
                  </TableCell>
                  <TableCell className="py-2 text-sm text-muted-foreground">
                    Valor original na assinatura do contrato
                  </TableCell>
                  <TableCell className="py-2 text-right text-xs text-muted-foreground">
                    -
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>

          <DialogFooter className="sm:justify-between">
            <p className="text-xs text-muted-foreground self-center">
              Para corrigir um reajuste anterior, desfaça os lançamentos a partir do mais recente.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setHistoryOpen(false)}>
                Fechar
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setHistoryOpen(false);
                  openApplyDialog();
                }}
              >
                <Plus className="mr-1.5 size-4" aria-hidden="true" />
                Aplicar reajuste
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Aplicar novo reajuste (inclusive histórico sequencial) */}
      <Dialog
        open={applyOpen}
        onOpenChange={(nextOpen) => {
          setApplyOpen(nextOpen);
          if (!nextOpen) {
            setState({});
            setSessionMessage(null);
          }
        }}
      >
        <DialogContent className="rounded-lg">
          <DialogHeader>
            <DialogTitle>Aplicar reajuste contratual</DialogTitle>
            <DialogDescription>
              Atualiza o valor reajustado do contrato e registra no histórico preservando o valor
              original ({formatCurrency(originalAmount)}). Títulos já gerados não são alterados.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            {sessionMessage ? (
              <div className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-sm text-success">
                {sessionMessage}
              </div>
            ) : null}

            <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm flex items-center justify-between">
              <span className="text-muted-foreground">Valor base atual para este reajuste</span>
              <strong className="tabular-nums text-foreground">
                {formatCurrency(activeBaseAmount)}
              </strong>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                size="sm"
                variant={mode === "percent" ? "default" : "outline"}
                onClick={() => setMode("percent")}
              >
                Por percentual (%)
              </Button>
              <Button
                type="button"
                size="sm"
                variant={mode === "amount" ? "default" : "outline"}
                onClick={() => setMode("amount")}
              >
                Por novo valor (R$)
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {mode === "percent" ? (
                <div className="space-y-2">
                  <Label htmlFor="readj-percent">Percentual (%)</Label>
                  <Input
                    id="readj-percent"
                    type="number"
                    step="0.01"
                    placeholder="Ex.: 4.50"
                    value={percentApplied}
                    onChange={(e) => setPercentApplied(e.target.value)}
                    required
                  />
                  {state.errors?.percentApplied ? (
                    <p className="text-xs text-destructive">{state.errors.percentApplied[0]}</p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="readj-amount">Novo valor (R$)</Label>
                  <Input
                    id="readj-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder={activeBaseAmount}
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    required
                  />
                  {state.errors?.newAmount ? (
                    <p className="text-xs text-destructive">{state.errors.newAmount[0]}</p>
                  ) : null}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="readj-index">Índice utilizado</Label>
                <Select
                  value={indexUsed}
                  onValueChange={(v) => setIndexUsed(v as typeof indexUsed)}
                >
                  <SelectTrigger id="readj-index" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INDEX_CHOICES.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="readj-date">Data de vigência</Label>
              <Input
                id="readj-date"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                required
              />
              {state.errors?.effectiveDate ? (
                <p className="text-xs text-destructive">{state.errors.effectiveDate[0]}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Para lançar histórico de contratos antigos, informe os reajustes em ordem
                  cronológica (do mais antigo ao mais recente).
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="readj-notes">Observações (opcional)</Label>
              <Input
                id="readj-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Reajuste anual IPCA acumulado 12 meses"
              />
            </div>

            {preview ? (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Valor anterior</span>
                  <span className="tabular-nums">{formatCurrency(baseNumber)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-muted-foreground">Variação</span>
                  <span className="font-medium text-primary tabular-nums">
                    {formatSignedPercent(preview.percentApplied)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between border-t pt-1 font-semibold">
                  <span>Novo valor reajustado</span>
                  <span className="tabular-nums">{formatCurrency(preview.newAmount)}</span>
                </div>
              </div>
            ) : null}

            {state.errors?.form ? (
              <p className="text-sm text-destructive">{state.errors.form[0]}</p>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setApplyOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={(event) => {
                  if (!event.currentTarget.form?.reportValidity()) {
                    return;
                  }
                  submitReadjustment(true);
                }}
              >
                {isPending ? "Salvando..." : "Aplicar e lançar próximo"}
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Aplicando..." : "Confirmar reajuste"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
