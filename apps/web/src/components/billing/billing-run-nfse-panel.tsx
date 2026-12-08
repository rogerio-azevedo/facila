"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { FileTextIcon, LandmarkIcon, MailIcon } from "lucide-react";

import { BillingEmailProgressDialog } from "@/components/billing/billing-email-progress-dialog";
import { InterBoletoProgressDialog } from "@/components/billing/inter-boleto-progress-dialog";
import { NfseEmissionProgressDialog } from "@/components/service-invoices/nfse-emission-progress-dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBillingBatchEmail } from "@/hooks/use-billing-batch-email";
import { useInterBatchBoleto } from "@/hooks/use-inter-batch-boleto";
import { useNfseBatchEmission } from "@/hooks/use-nfse-batch-emission";
import { canEmitNfseByStatus } from "@/lib/account-receivable-nfse-eligibility";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { accountReceivableStatusLabels } from "@/schemas/accounts-receivable";
import { billingRunItemStatusLabels } from "@/schemas/billing-runs";
import { accountReceivableNfseStatusLabels } from "@/schemas/service-invoices";

export type BillingRunNfseItem = {
  id: string;
  contractId: string;
  contractName: string;
  clientName: string;
  accountReceivableId: string | null;
  amount: string | null;
  dueDate: Date | null;
  status: "generated" | "skipped" | "error";
  receivableStatus: "pending" | "partially_paid" | "paid" | "canceled" | null;
  paidAmount: string | null;
  nfseStatus: "none" | "pending" | "authorized" | "rejected" | "error" | "canceled" | null;
  boletoProvider: string | null;
  nossoNumero: string | null;
  billingDocumentsSentAt: Date | null;
  skipReason: string | null;
  errorMessage: string | null;
};

type BillingRunNfsePanelProps = {
  items: BillingRunNfseItem[];
};

function getSelectableItems(items: BillingRunNfseItem[]) {
  return items.filter(
    (item) =>
      item.status === "generated" &&
      item.accountReceivableId &&
      (item.receivableStatus === "pending" || item.receivableStatus === "partially_paid"),
  );
}

export function BillingRunNfsePanel({ items }: BillingRunNfsePanelProps) {
  const selectableItems = useMemo(() => getSelectableItems(items), [items]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    return new Set(
      selectableItems
        .map((item) => item.accountReceivableId)
        .filter((id): id is string => Boolean(id)),
    );
  });
  const nfseBatch = useNfseBatchEmission();
  const interBatch = useInterBatchBoleto();
  const emailBatch = useBillingBatchEmail();

  const selectedItems = selectableItems.filter(
    (item) => item.accountReceivableId && selectedIds.has(item.accountReceivableId),
  );

  const selectedNfseEligible = selectedItems.filter((item) =>
    canEmitNfseByStatus(item.receivableStatus ?? "pending", item.nfseStatus ?? "none"),
  );

  const selectedBoletoEligible = selectedItems.filter((item) => !item.nossoNumero);
  const selectedEmailEligible = selectedItems;

  const allSelected =
    selectableItems.length > 0 &&
    selectableItems.every(
      (item) => item.accountReceivableId && selectedIds.has(item.accountReceivableId),
    );
  const someSelected = selectableItems.some(
    (item) => item.accountReceivableId && selectedIds.has(item.accountReceivableId),
  );

  function toggleSelection(accountReceivableId: string, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(accountReceivableId);
      } else {
        next.delete(accountReceivableId);
      }
      return next;
    });
  }

  function toggleSelectAll(checked: boolean) {
    if (checked) {
      setSelectedIds(
        new Set(
          selectableItems
            .map((item) => item.accountReceivableId)
            .filter((id): id is string => Boolean(id)),
        ),
      );
      return;
    }

    setSelectedIds(new Set());
  }

  function handleEmitNfse() {
    nfseBatch.startEmission(
      selectedNfseEligible.map((item) => ({
        id: item.accountReceivableId!,
        label: `${item.clientName} · ${item.contractName}`,
        amount: item.amount ?? undefined,
      })),
    );
  }

  function handleEmitBoletos() {
    interBatch.startEmission(
      selectedBoletoEligible.map((item) => ({
        id: item.accountReceivableId!,
        label: `${item.clientName} · ${item.contractName}`,
        amount: item.amount ?? undefined,
      })),
    );
  }

  function handleDispatchEmails() {
    emailBatch.startDispatch(
      selectedEmailEligible.map((item) => ({
        id: item.accountReceivableId!,
        label: `${item.clientName} · ${item.contractName}`,
        amount: item.amount ?? undefined,
      })),
      "invoice_package",
    );
  }

  const busy = nfseBatch.running || interBatch.running || emailBatch.running;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-sm text-muted-foreground">
          {selectedItems.length} de {selectableItems.length} título(s) em aberto selecionado(s) ·{" "}
          {selectedNfseEligible.length} sem NFS-e · {selectedBoletoEligible.length} sem boleto
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={selectedNfseEligible.length === 0 || busy}
            onClick={handleEmitNfse}
          >
            <FileTextIcon className="mr-1.5 size-4" />
            {nfseBatch.running
              ? "Emitindo NFS-e..."
              : `Emitir NFS-e (${selectedNfseEligible.length})`}
          </Button>

          <Button
            variant="outline"
            disabled={selectedBoletoEligible.length === 0 || busy}
            onClick={handleEmitBoletos}
          >
            <LandmarkIcon className="mr-1.5 size-4" />
            {interBatch.running
              ? "Emitindo boletos..."
              : `Emitir Boletos Inter (${selectedBoletoEligible.length})`}
          </Button>

          <Button
            disabled={selectedEmailEligible.length === 0 || busy}
            onClick={handleDispatchEmails}
          >
            <MailIcon className="mr-1.5 size-4" />
            {emailBatch.running
              ? "Enviando e-mails..."
              : `Enviar E-mails (${selectedEmailEligible.length})`}
          </Button>
        </div>
      </div>

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="h-9 w-10 py-2">
                {selectableItems.length > 0 ? (
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={allSelected}
                    ref={(element) => {
                      if (element) {
                        element.indeterminate = someSelected && !allSelected;
                      }
                    }}
                    onChange={(event) => toggleSelectAll(event.target.checked)}
                    aria-label="Selecionar todos os títulos em aberto"
                  />
                ) : null}
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Cliente
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Contrato
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Valor
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Vencimento
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Lote
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                NFS-e
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Boleto Inter
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Envio
              </TableHead>
              <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Pagamento
              </TableHead>
              <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Título
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="h-16 text-center text-muted-foreground">
                  Nenhum item neste lote
                </TableCell>
              </TableRow>
            ) : (
              items.map((item) => {
                const canSelect =
                  item.status === "generated" &&
                  item.accountReceivableId &&
                  (item.receivableStatus === "pending" ||
                    item.receivableStatus === "partially_paid");

                return (
                  <TableRow key={item.id}>
                    <TableCell className="py-2">
                      {canSelect && item.accountReceivableId ? (
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={selectedIds.has(item.accountReceivableId)}
                          onChange={(event) =>
                            toggleSelection(item.accountReceivableId!, event.target.checked)
                          }
                          aria-label={`Selecionar ${item.contractName}`}
                        />
                      ) : null}
                    </TableCell>
                    <TableCell className="py-2 font-medium">{item.clientName}</TableCell>
                    <TableCell className="py-2">{item.contractName}</TableCell>
                    <TableCell className="py-2 tabular-nums">
                      {item.amount ? formatCurrency(item.amount) : "-"}
                    </TableCell>
                    <TableCell className="py-2">
                      {item.dueDate ? formatDate(item.dueDate) : "-"}
                    </TableCell>
                    <TableCell className="py-2 text-sm">
                      {billingRunItemStatusLabels[item.status]}
                      {item.skipReason ? (
                        <span className="block text-xs text-muted-foreground">
                          {item.skipReason}
                        </span>
                      ) : null}
                      {item.errorMessage ? (
                        <span className="block text-xs text-destructive">
                          {item.errorMessage}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="py-2 text-sm">
                      {item.nfseStatus
                        ? accountReceivableNfseStatusLabels[item.nfseStatus]
                        : "-"}
                    </TableCell>
                    <TableCell className="py-2 text-xs">
                      {item.nossoNumero && item.accountReceivableId ? (
                        <a
                          href={`/api/accounts-receivable/${item.accountReceivableId}/boleto`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-primary hover:underline"
                        >
                          Inter · {item.nossoNumero}
                        </a>
                      ) : (
                        <span className="text-muted-foreground">Não emitido</span>
                      )}
                    </TableCell>
                    <TableCell className="py-2 text-xs">
                      {item.billingDocumentsSentAt ? (
                        <span className="font-medium text-success">
                          Enviado {formatDate(item.billingDocumentsSentAt)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Pendente</span>
                      )}
                    </TableCell>
                    <TableCell className="py-2 text-sm">
                      {item.receivableStatus
                        ? accountReceivableStatusLabels[item.receivableStatus]
                        : "-"}
                    </TableCell>
                    <TableCell className="py-2 text-right">
                      {item.accountReceivableId ? (
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/accounts-receivable/${item.accountReceivableId}`}>
                            Abrir
                          </Link>
                        </Button>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <NfseEmissionProgressDialog
        open={nfseBatch.open}
        items={nfseBatch.items}
        running={nfseBatch.running}
        onClose={nfseBatch.close}
        onRetryFailed={nfseBatch.retryFailed}
      />

      <InterBoletoProgressDialog
        open={interBatch.open}
        items={interBatch.items}
        running={interBatch.running}
        onClose={interBatch.close}
        onRetryFailed={interBatch.retryFailed}
      />

      <BillingEmailProgressDialog
        open={emailBatch.open}
        items={emailBatch.items}
        running={emailBatch.running}
        onClose={emailBatch.close}
        onRetryFailed={emailBatch.retryFailed}
      />
    </div>
  );
}
