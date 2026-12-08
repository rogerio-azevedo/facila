import Link from "next/link";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCompetenceMonth } from "@/lib/billing";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { billingRunStatusLabels } from "@/schemas/billing-runs";
import type { BillingRunListItem } from "@/server/dal/billing-runs";

type BillingRunsHistoryProps = {
  runs: BillingRunListItem[];
};

const runStatusStyles: Record<BillingRunListItem["status"], string> = {
  processing: "bg-primary/10 text-primary",
  completed: "bg-success-soft text-success",
  partial_failed: "bg-warning-soft text-warning",
  failed: "bg-destructive/10 text-destructive",
};

export function BillingRunsHistory({ runs }: BillingRunsHistoryProps) {
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Competência
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Status
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Gerados
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ignorados
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Erros
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Total
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Executado em
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="h-16 text-center text-muted-foreground">
                Nenhum faturamento em lote executado ainda
              </TableCell>
            </TableRow>
          ) : (
            runs.map((run) => (
              <TableRow key={run.id}>
                <TableCell className="py-2">
                  <Link href={`/billing/${run.id}`} className="font-medium hover:underline">
                    {formatCompetenceMonth(run.competenceDate)}
                  </Link>
                  {run.notes ? (
                    <span className="block text-xs text-muted-foreground">{run.notes}</span>
                  ) : null}
                </TableCell>
                <TableCell className="py-2">
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${runStatusStyles[run.status]}`}
                  >
                    {billingRunStatusLabels[run.status]}
                  </span>
                </TableCell>
                <TableCell className="py-2 tabular-nums">{run.generatedCount}</TableCell>
                <TableCell className="py-2 tabular-nums">{run.skippedCount}</TableCell>
                <TableCell className="py-2 tabular-nums">{run.errorCount}</TableCell>
                <TableCell className="py-2 tabular-nums">
                  {formatCurrency(run.totalAmount)}
                </TableCell>
                <TableCell className="py-2">
                  {formatDate(run.completedAt ?? run.createdAt)}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
