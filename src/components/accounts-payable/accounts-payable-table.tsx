import Link from "next/link";
import { PaperclipIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isOverdue } from "@/lib/billing";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { accountPayableStatusLabels } from "@/schemas/accounts-payable";
import { paymentMethodLabels } from "@/schemas/accounts-receivable";
import type {
  AccountPayablePaymentMethod,
  AccountPayableStatus,
} from "@/server/dal/accounts-payable";

export type AccountPayableTableRow = {
  id: string;
  description: string;
  supplierName: string | null;
  categoryName: string | null;
  installmentNumber: number | null;
  installmentTotal: number | null;
  amount: string;
  paidAmount: string | null;
  dueDate: Date;
  status: AccountPayableStatus;
  paymentDate: Date | null;
  paymentMethod: AccountPayablePaymentMethod | null;
  documentNumber: string | null;
  attachmentFilename: string | null;
};

function getStatusBadge(row: AccountPayableTableRow) {
  if (isOverdue(row.status, row.dueDate)) {
    return {
      label: row.status === "partially_paid" ? "Vencido (Parcial)" : "Vencido",
      className: "bg-destructive/10 text-destructive",
    };
  }

  switch (row.status) {
    case "paid":
      return {
        label: accountPayableStatusLabels.paid,
        className: "bg-success-soft text-success",
      };
    case "partially_paid":
      return {
        label: accountPayableStatusLabels.partially_paid,
        className: "bg-warning-soft text-warning",
      };
    case "canceled":
      return {
        label: accountPayableStatusLabels.canceled,
        className: "bg-muted text-muted-foreground",
      };
    default:
      return {
        label: accountPayableStatusLabels.pending,
        className: "bg-primary/10 text-primary",
      };
  }
}

type AccountsPayableTableProps = {
  rows: AccountPayableTableRow[];
};

export function AccountsPayableTable({ rows }: AccountsPayableTableProps) {
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Descrição
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Fornecedor
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Categoria DRE
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Vencimento
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Valor
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Status
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Pagamento
            </TableHead>
            <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ações
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                Nenhuma conta a pagar encontrada
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => {
              const badge = getStatusBadge(row);

              return (
                <TableRow key={row.id}>
                  <TableCell className="py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{row.description}</span>
                      {row.installmentNumber && row.installmentTotal ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {row.installmentNumber}/{row.installmentTotal}
                        </span>
                      ) : null}
                      {row.attachmentFilename ? (
                        <a
                          href={`/api/accounts-payable/${row.id}/attachment`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Anexo: ${row.attachmentFilename}`}
                          className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary hover:underline"
                        >
                          <PaperclipIcon className="size-3" />
                          Anexo
                        </a>
                      ) : null}
                    </div>
                    {row.documentNumber ? (
                      <p className="text-xs text-muted-foreground">Doc.: {row.documentNumber}</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="py-2 text-sm">{row.supplierName ?? "-"}</TableCell>
                  <TableCell className="py-2 text-sm text-muted-foreground">
                    {row.categoryName ?? "-"}
                  </TableCell>
                  <TableCell className="py-2">{formatDate(row.dueDate)}</TableCell>
                  <TableCell className="py-2 tabular-nums">
                    <div>{formatCurrency(row.amount)}</div>
                    {row.status === "partially_paid" && row.paidAmount ? (
                      <div className="text-xs text-muted-foreground">
                        Pago {formatCurrency(row.paidAmount)}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="py-2">
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                  </TableCell>
                  <TableCell className="py-2 text-sm">
                    {row.paymentMethod
                      ? `${paymentMethodLabels[row.paymentMethod]}${row.paymentDate ? ` (${formatDate(row.paymentDate)})` : ""}`
                      : "-"}
                  </TableCell>
                  <TableCell className="py-2 text-right">
                    <Button asChild size="sm">
                      <Link href={`/accounts-payable/${row.id}`}>Abrir</Link>
                    </Button>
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
