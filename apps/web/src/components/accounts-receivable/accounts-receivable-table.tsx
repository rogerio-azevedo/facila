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
import { formatCompetenceMonth, isOverdue } from "@/lib/billing";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { appendReturnTo } from "@/lib/return-to";
import {
  accountReceivableStatusLabels,
  paymentMethodLabels,
} from "@/schemas/accounts-receivable";
import { accountReceivableNfseStatusLabels } from "@/schemas/service-invoices";

export type AccountReceivableTableRow = {
  id: string;
  clientId: string;
  clientName?: string;
  issuerId?: string | null;
  issuerName?: string | null;
  contractId: string | null;
  contractName?: string | null;
  description?: string;
  origin?: "batch_billing" | "manual" | "sales_order" | "service_order";
  installmentNumber?: number | null;
  installmentTotal?: number | null;
  amount: string;
  paidAmount?: string | null;
  competenceDate: Date;
  dueDate: Date;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  paymentDate: Date | null;
  paymentMethod:
    | "pix"
    | "boleto"
    | "transfer"
    | "cash"
    | "credit_card"
    | "debit_card"
    | "other"
    | null;
  nfseStatus: "none" | "pending" | "authorized" | "rejected" | "error" | "canceled";
};

type AccountsReceivableTableProps = {
  rows: AccountReceivableTableRow[];
  showClient?: boolean;
  showIssuer?: boolean;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelection?: (id: string, checked: boolean) => void;
  onToggleSelectAll?: (checked: boolean) => void;
  allSelected?: boolean;
  someSelected?: boolean;
  returnTo?: string;
};

function getStatusBadge(row: AccountReceivableTableRow) {
  if (isOverdue(row.status, row.dueDate)) {
    return {
      label: row.status === "partially_paid" ? "Vencido (Parcial)" : "Vencido",
      className: "bg-destructive/10 text-destructive",
    };
  }

  switch (row.status) {
    case "paid":
      return {
        label: accountReceivableStatusLabels.paid,
        className: "bg-success-soft text-success",
      };
    case "partially_paid":
      return {
        label: accountReceivableStatusLabels.partially_paid,
        className: "bg-warning-soft text-warning",
      };
    case "canceled":
      return {
        label: accountReceivableStatusLabels.canceled,
        className: "bg-muted text-muted-foreground",
      };
    default:
      return {
        label: accountReceivableStatusLabels.pending,
        className: "bg-primary/10 text-primary",
      };
  }
}

function getContractLabel(row: AccountReceivableTableRow) {
  if (row.contractName) {
    return row.contractName;
  }

  if (row.contractId) {
    return "Contrato removido";
  }

  if (row.origin === "sales_order") {
    return "Pedido de venda";
  }

  if (row.origin === "service_order") {
    return "Ordem de serviço";
  }

  return "Avulso";
}

export function AccountsReceivableTable({
  rows,
  showClient = false,
  showIssuer = false,
  selectable = false,
  selectedIds,
  onToggleSelection,
  onToggleSelectAll,
  allSelected = false,
  someSelected = false,
  returnTo,
}: AccountsReceivableTableProps) {
  const colSpan = 8 + (showClient ? 1 : 0) + (showIssuer ? 1 : 0) + (selectable ? 1 : 0);

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            {selectable ? (
              <TableHead className="h-9 w-10 py-2">
                {rows.length > 0 ? (
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={allSelected}
                    ref={(element) => {
                      if (element) {
                        element.indeterminate = someSelected && !allSelected;
                      }
                    }}
                    onChange={(event) => onToggleSelectAll?.(event.target.checked)}
                    aria-label="Selecionar todas as contas"
                  />
                ) : null}
              </TableHead>
            ) : null}
            {showClient ? (
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Cliente
              </TableHead>
            ) : null}
            {showIssuer ? (
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Emissor
              </TableHead>
            ) : null}
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Origem / Descrição
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Competência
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
              NFS-e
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
              <TableCell colSpan={colSpan} className="h-24 text-center text-muted-foreground">
                Nenhuma conta a receber encontrada
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => {
              const badge = getStatusBadge(row);
              const originLabel = getContractLabel(row);

              return (
                <TableRow key={row.id}>
                  {selectable ? (
                    <TableCell className="py-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={selectedIds?.has(row.id) ?? false}
                        onChange={(event) => onToggleSelection?.(row.id, event.target.checked)}
                        aria-label={`Selecionar ${originLabel}`}
                      />
                    </TableCell>
                  ) : null}
                  {showClient ? (
                    <TableCell className="py-2">{row.clientName ?? "-"}</TableCell>
                  ) : null}
                  {showIssuer ? (
                    <TableCell className="py-2 text-xs text-muted-foreground">
                      {row.issuerName ?? "Padrão"}
                    </TableCell>
                  ) : null}
                  <TableCell className="py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium">{originLabel}</span>
                      {row.installmentNumber && row.installmentTotal ? (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {row.installmentNumber}/{row.installmentTotal}
                        </span>
                      ) : null}
                    </div>
                    {row.description && row.description !== originLabel ? (
                      <p className="max-w-[260px] truncate text-xs text-muted-foreground">
                        {row.description}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="py-2">
                    {formatCompetenceMonth(row.competenceDate)}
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
                    {accountReceivableNfseStatusLabels[row.nfseStatus]}
                  </TableCell>
                  <TableCell className="py-2 text-sm">
                    {row.paymentMethod
                      ? `${paymentMethodLabels[row.paymentMethod]}${row.paymentDate ? ` (${formatDate(row.paymentDate)})` : ""}`
                      : "-"}
                  </TableCell>
                  <TableCell className="py-2 text-right">
                    <Button asChild size="sm">
                      <Link href={appendReturnTo(`/accounts-receivable/${row.id}`, returnTo)}>
                        Abrir
                      </Link>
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
