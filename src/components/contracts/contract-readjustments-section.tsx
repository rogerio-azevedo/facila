"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { TrendingUp } from "lucide-react";

import { applyContractReadjustmentAction } from "@/actions/contract-readjustments";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { calculateContractReadjustment } from "@/lib/billing";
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
  currentAmount: string;
  defaultIndex?: "IPCA" | "IGPM" | "INPC" | "FIXED" | null;
  lastReadjustedAt: Date | null;
  readjustments: ContractReadjustmentRow[];
};

const INDEX_CHOICES = [
  { value: "IPCA", label: "IPCA" },
  { value: "IGPM", label: "IGPM" },
  { value: "INPC", label: "INPC" },
  { value: "FIXED", label: "Fixo / Manual" },
] as const;

export function ContractReadjustmentsSection({
  contractId,
  currentAmount,
  defaultIndex,
  lastReadjustedAt,
  readjustments,
}: ContractReadjustmentsSectionProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"percent" | "amount">("percent");
  const [percentApplied, setPercentApplied] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [indexUsed, setIndexUsed] = useState<"IPCA" | "IGPM" | "INPC" | "FIXED">(
    defaultIndex ?? "IPCA",
  );
  const [effectiveDate, setEffectiveDate] = useState(() => toDateInputValue(new Date()));
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<ContractReadjustmentFormState>({});
  const [isPending, startTransition] = useTransition();

  const currentNumber = Number(currentAmount);

  let preview: { newAmount: number; percentApplied: number } | null = null;
  try {
    if (mode === "percent" && percentApplied.trim() !== "") {
      const pct = Number(percentApplied.replace(",", "."));
      if (Number.isFinite(pct) && pct > -100) {
        const res = calculateContractReadjustment({
          previousAmount: currentNumber,
          percentApplied: pct,
        });
        preview = { newAmount: res.newAmount, percentApplied: res.percentApplied };
      }
    } else if (mode === "amount" && newAmount.trim() !== "") {
      const amt = Number(newAmount.replace(",", "."));
      if (Number.isFinite(amt) && amt > 0) {
        const res = calculateContractReadjustment({
          previousAmount: currentNumber,
          newAmount: amt,
        });
        preview = { newAmount: res.newAmount, percentApplied: res.percentApplied };
      }
    }
  } catch {
    preview = null;
  }

  const resetDialog = () => {
    setMode("percent");
    setPercentApplied("");
    setNewAmount("");
    setIndexUsed(defaultIndex ?? "IPCA");
    setEffectiveDate(toDateInputValue(new Date()));
    setNotes("");
    setState({});
  };

  const handleApply = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(async () => {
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

      setOpen(false);
      resetDialog();
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="size-4 text-primary" />
            Histórico de reajustes
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Valor atual: <strong className="text-foreground">{formatCurrency(currentAmount)}</strong>
            {lastReadjustedAt
              ? ` · Último reajuste em ${formatDate(lastReadjustedAt)}`
              : " · Nenhum reajuste aplicado"}
          </p>
        </div>

        <Dialog
          open={open}
          onOpenChange={(nextOpen) => {
            setOpen(nextOpen);
            if (!nextOpen) {
              resetDialog();
            }
          }}
        >
          <DialogTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <TrendingUp className="mr-1.5 size-4" />
              Aplicar reajuste
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Aplicar reajuste contratual</DialogTitle>
              <DialogDescription>
                Atualiza o valor do contrato e registra o histórico para auditoria. Títulos já
                gerados não são alterados.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleApply} className="space-y-4">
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
                      <p className="text-xs text-destructive">
                        {state.errors.percentApplied[0]}
                      </p>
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
                      placeholder={currentAmount}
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
                    <span className="tabular-nums">{formatCurrency(currentNumber)}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-muted-foreground">Variação</span>
                    <span className="font-medium text-primary tabular-nums">
                      {preview.percentApplied >= 0 ? "+" : ""}
                      {preview.percentApplied.toFixed(2)}%
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between border-t pt-1 font-semibold">
                    <span>Novo valor do contrato</span>
                    <span className="tabular-nums">{formatCurrency(preview.newAmount)}</span>
                  </div>
                </div>
              ) : null}

              {state.errors?.form ? (
                <p className="text-sm text-destructive">{state.errors.form[0]}</p>
              ) : null}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Aplicando..." : "Confirmar reajuste"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </CardHeader>

      <CardContent>
        {readjustments.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum reajuste registrado para este contrato até o momento.
          </p>
        ) : (
          <div className="rounded-md border">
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {readjustments.map((row) => {
                  const pct = Number(row.percentApplied);
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="py-2">{formatDate(row.effectiveDate)}</TableCell>
                      <TableCell className="py-2">
                        {READJUSTMENT_INDEX_LABELS[row.indexUsed]}
                      </TableCell>
                      <TableCell className="py-2 tabular-nums text-muted-foreground">
                        {formatCurrency(row.previousAmount)}
                      </TableCell>
                      <TableCell className="py-2 tabular-nums font-medium text-primary">
                        {pct >= 0 ? "+" : ""}
                        {pct.toFixed(2)}%
                      </TableCell>
                      <TableCell className="py-2 tabular-nums font-medium">
                        {formatCurrency(row.newAmount)}
                      </TableCell>
                      <TableCell className="py-2 text-sm text-muted-foreground">
                        {row.notes ?? "-"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
