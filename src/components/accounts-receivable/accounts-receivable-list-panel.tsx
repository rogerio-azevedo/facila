"use client";

import { useMemo, useState } from "react";
import { FileTextIcon, LandmarkIcon, MailIcon } from "lucide-react";

import {
  AccountsReceivableTable,
  type AccountReceivableTableRow,
} from "@/components/accounts-receivable/accounts-receivable-table";
import { BillingEmailProgressDialog } from "@/components/billing/billing-email-progress-dialog";
import { InterBoletoProgressDialog } from "@/components/billing/inter-boleto-progress-dialog";
import { NfseEmissionProgressDialog } from "@/components/service-invoices/nfse-emission-progress-dialog";
import { Button } from "@/components/ui/button";
import { useBillingBatchEmail } from "@/hooks/use-billing-batch-email";
import { useInterBatchBoleto } from "@/hooks/use-inter-batch-boleto";
import { useNfseBatchEmission } from "@/hooks/use-nfse-batch-emission";
import {
  canEmitNfseForAccountReceivable,
  getAccountReceivableRowLabel,
} from "@/lib/account-receivable-nfse-eligibility";

type AccountsReceivableListPanelProps = {
  rows: AccountReceivableTableRow[];
  showIssuer?: boolean;
};

export function AccountsReceivableListPanel({
  rows,
  showIssuer = false,
}: AccountsReceivableListPanelProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const nfseBatch = useNfseBatchEmission();
  const interBatch = useInterBatchBoleto();
  const emailBatch = useBillingBatchEmail();

  const selectedRows = useMemo(
    () => rows.filter((row) => selectedIds.has(row.id)),
    [rows, selectedIds],
  );

  const selectedEmittableRows = useMemo(
    () => selectedRows.filter(canEmitNfseForAccountReceivable),
    [selectedRows],
  );

  const selectedBoletoEligibleRows = useMemo(
    () =>
      selectedRows.filter(
        (row) => row.status === "pending" || row.status === "partially_paid",
      ),
    [selectedRows],
  );

  const allSelected = rows.length > 0 && rows.every((row) => selectedIds.has(row.id));
  const someSelected = rows.some((row) => selectedIds.has(row.id));

  function toggleSelection(id: string, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  function toggleSelectAll(checked: boolean) {
    if (checked) {
      setSelectedIds(new Set(rows.map((row) => row.id)));
      return;
    }

    setSelectedIds(new Set());
  }

  function handleEmitNfse() {
    nfseBatch.startEmission(
      selectedEmittableRows.map((row) => ({
        id: row.id,
        label: getAccountReceivableRowLabel(row),
        amount: row.amount,
      })),
    );
  }

  function handleEmitBoletos() {
    interBatch.startEmission(
      selectedBoletoEligibleRows.map((row) => ({
        id: row.id,
        label: getAccountReceivableRowLabel(row),
        amount: row.amount,
      })),
    );
  }

  function handleDispatchEmails() {
    emailBatch.startDispatch(
      selectedBoletoEligibleRows.map((row) => ({
        id: row.id,
        label: getAccountReceivableRowLabel(row),
        amount: row.amount,
      })),
      "invoice_package",
    );
  }

  const busy = nfseBatch.running || interBatch.running || emailBatch.running;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-sm text-muted-foreground">
          {selectedIds.size > 0
            ? `${selectedIds.size} selecionada(s) · ${selectedEmittableRows.length} elegível(is) para NFS-e · ${selectedBoletoEligibleRows.length} em aberto`
            : "Selecione contas para emitir NFS-e, Boletos + Pix Inter ou enviar cobranças por e-mail em lote"}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={selectedEmittableRows.length === 0 || busy}
            onClick={handleEmitNfse}
            className="shrink-0"
          >
            <FileTextIcon className="mr-1.5 size-4" />
            {nfseBatch.running ? "Emitindo NFS-e..." : "Emitir NFS-e"}
          </Button>
          <Button
            variant="outline"
            disabled={selectedBoletoEligibleRows.length === 0 || busy}
            onClick={handleEmitBoletos}
            className="shrink-0"
          >
            <LandmarkIcon className="mr-1.5 size-4" />
            {interBatch.running ? "Emitindo boletos..." : "Emitir Boletos Inter"}
          </Button>
          <Button
            variant="outline"
            disabled={selectedBoletoEligibleRows.length === 0 || busy}
            onClick={handleDispatchEmails}
            className="shrink-0"
          >
            <MailIcon className="mr-1.5 size-4" />
            {emailBatch.running ? "Enviando e-mails..." : "Enviar E-mails"}
          </Button>
        </div>
      </div>

      <AccountsReceivableTable
        rows={rows}
        showClient
        showIssuer={showIssuer}
        selectable
        selectedIds={selectedIds}
        onToggleSelection={toggleSelection}
        onToggleSelectAll={toggleSelectAll}
        allSelected={allSelected}
        someSelected={someSelected}
      />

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
