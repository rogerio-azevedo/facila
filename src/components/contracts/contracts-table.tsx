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
import type { BillingCycle } from "@/lib/billing";
import { formatCurrency, formatDateRange } from "@/lib/format-currency";
import { appendReturnTo } from "@/lib/return-to";
import { BILLING_CYCLE_LABELS, CONTRACT_STATUS_LABELS } from "@/schemas/contracts";

export type ContractTableRow = {
  id: string;
  clientId: string;
  clientName?: string;
  name: string;
  amount: string;
  status: "active" | "inactive" | "suspended" | "ended";
  dueDay: number;
  billingCycle?: BillingCycle;
  startDate: Date;
  endDate: Date | null;
};

const statusBadgeStyles: Record<ContractTableRow["status"], string> = {
  active: "bg-success-soft text-success",
  inactive: "bg-muted text-muted-foreground",
  suspended: "bg-warning-soft text-warning",
  ended: "bg-destructive/10 text-destructive",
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
            rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="py-2 font-medium">{row.name}</TableCell>
                {showClient ? (
                  <TableCell className="py-2">{row.clientName ?? "-"}</TableCell>
                ) : null}
                <TableCell className="py-2 tabular-nums">{formatCurrency(row.amount)}</TableCell>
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
                  <Button asChild size="sm">
                    <Link href={appendReturnTo(`/contracts/${row.id}`, returnTo)}>Abrir</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
