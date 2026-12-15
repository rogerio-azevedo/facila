import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { calculateAccumulatedReadjustment, type BillingCycle } from "@/lib/billing";
import { formatCurrency, formatDateRange } from "@/lib/format-currency";
import { appendReturnTo } from "@/lib/return-to";
import {
  BILLING_CYCLE_LABELS,
  CONTRACT_STATUS_LABELS,
  type ContractStatus,
} from "@/schemas/contracts";

export type ContractTableRow = {
  id: string;
  clientId: string;
  clientName?: string;
  name: string;
  originalAmount: string;
  amount: string;
  status: ContractStatus;
  dueDay: number;
  billingCycle?: BillingCycle;
  hasPenalty?: boolean;
  penaltyTerms?: string | null;
  readjustmentCount?: number;
  startDate: Date;
  endDate: Date | null;
};

const statusBadgeStyles: Record<ContractStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  pending_signature: "bg-warning-soft text-warning",
  pending_activation: "bg-primary/10 text-primary",
  active: "bg-success-soft text-success",
  inactive: "bg-muted text-muted-foreground",
  suspended: "bg-destructive/10 text-destructive",
  ended: "bg-muted text-muted-foreground",
};

type ContractsTableProps = {
  rows: ContractTableRow[];
  showClient?: boolean;
  returnTo?: string;
};

export function ContractsTable({ rows, showClient = false, returnTo }: ContractsTableProps) {
  const colSpan = 7 + (showClient ? 1 : 0);

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Nome
            </TableHead>
            {showClient ? (
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Cliente
              </TableHead>
            ) : null}
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Valor
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ciclo
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Vigência
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Vencimento
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Status
            </TableHead>
            <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ações
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={colSpan} className="h-24 text-center text-muted-foreground">
                Nenhum contrato encontrado
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => {
              const readjustmentCount = row.readjustmentCount ?? 0;
              const isReadjusted = readjustmentCount > 0 || row.originalAmount !== row.amount;
              const accumulated = isReadjusted
                ? calculateAccumulatedReadjustment({
                    originalAmount: Number(row.originalAmount),
                    currentAmount: Number(row.amount),
                  })
                : null;

              return (
                <TableRow key={row.id}>
                  <TableCell className="py-2 font-medium">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{row.name}</span>
                      {row.hasPenalty ? (
                        <span
                          title={row.penaltyTerms ?? "Contrato possui cláusula de multa"}
                          className="inline-flex items-center rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning"
                        >
                          Multa
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  {showClient ? (
                    <TableCell className="py-2">{row.clientName ?? "-"}</TableCell>
                  ) : null}
                  <TableCell className="py-2">
                    {accumulated ? (
                      <div className="space-y-0.5">
                        <div className="font-medium tabular-nums">
                          {formatCurrency(row.amount)}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          Original: {formatCurrency(row.originalAmount)}{" "}
                          <span className="font-medium text-primary">
                            ({accumulated.percentAccumulated >= 0 ? "+" : ""}
                            {accumulated.percentAccumulated.toFixed(1)}%)
                          </span>
                        </div>
                      </div>
                    ) : (
                      <span className="tabular-nums">{formatCurrency(row.amount)}</span>
                    )}
                  </TableCell>
                  <TableCell className="py-2 text-xs text-muted-foreground">
                    {BILLING_CYCLE_LABELS[row.billingCycle ?? "monthly"]}
                  </TableCell>
                  <TableCell className="py-2">
                    {formatDateRange(row.startDate, row.endDate)}
                  </TableCell>
                  <TableCell className="py-2">Dia {row.dueDay}</TableCell>
                  <TableCell className="py-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeStyles[row.status]}`}
                    >
                      {CONTRACT_STATUS_LABELS[row.status]}
                    </span>
                  </TableCell>
                  <TableCell className="py-2 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {readjustmentCount > 0 ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={appendReturnTo(`/contracts/${row.id}?history=1`, returnTo)}>
                            Histórico ({readjustmentCount})
                          </Link>
                        </Button>
                      ) : null}
                      <Button asChild size="sm">
                        <Link href={appendReturnTo(`/contracts/${row.id}`, returnTo)}>Abrir</Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}
