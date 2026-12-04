import type { AccountReceivableTableRow } from "@/components/accounts-receivable/accounts-receivable-table";

export function canEmitNfseByStatus(
  status: AccountReceivableTableRow["status"],
  nfseStatus: AccountReceivableTableRow["nfseStatus"],
) {
  return (
    (status === "pending" || status === "partially_paid") &&
    (nfseStatus === "none" ||
      nfseStatus === "rejected" ||
      nfseStatus === "canceled" ||
      nfseStatus === "error")
  );
}

export function canEmitNfseForAccountReceivable(row: AccountReceivableTableRow) {
  return canEmitNfseByStatus(row.status, row.nfseStatus);
}

export function getAccountReceivableRowLabel(row: AccountReceivableTableRow) {
  const contractLabel =
    row.contractName ?? (row.contractId ? "Contrato removido" : row.description ?? "Avulso");
  const clientLabel = row.clientName ?? "Cliente";
  const issuerSuffix = row.issuerName ? ` · Emissor: ${row.issuerName}` : "";

  return `${clientLabel} · ${contractLabel}${issuerSuffix}`;
}
