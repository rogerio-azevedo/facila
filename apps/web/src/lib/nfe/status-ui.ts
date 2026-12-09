export const PRODUCT_INVOICE_STATUS_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  draft: { label: "Rascunho", badgeClass: "bg-muted text-muted-foreground" },
  queued: { label: "Na fila", badgeClass: "bg-sky text-foreground" },
  processing: { label: "Processando SEFAZ", badgeClass: "bg-sky text-foreground" },
  authorized: {
    label: "Autorizada",
    badgeClass: "bg-success-soft text-success-foreground",
  },
  rejected: {
    label: "Rejeitada",
    badgeClass: "bg-destructive/15 text-destructive",
  },
  denied: {
    label: "Denegada",
    badgeClass: "bg-destructive/20 text-destructive",
  },
  retry_pending: {
    label: "Reenvio pendente",
    badgeClass: "bg-warning-soft text-warning-foreground",
  },
  reconciliation_required: {
    label: "Aguardando consulta",
    badgeClass: "bg-warning-soft text-warning-foreground",
  },
  manual_review: {
    label: "Revisão manual",
    badgeClass: "bg-warning-soft text-warning-foreground",
  },
  cancelling: {
    label: "Cancelando",
    badgeClass: "bg-warning-soft text-warning-foreground",
  },
  cancelled: {
    label: "Cancelada",
    badgeClass: "bg-muted text-muted-foreground line-through",
  },
  discarded: {
    label: "Descartada",
    badgeClass: "bg-muted text-muted-foreground",
  },
};

export function getProductInvoiceStatusMeta(status: string) {
  return (
    PRODUCT_INVOICE_STATUS_META[status] ?? {
      label: status,
      badgeClass: "bg-muted text-muted-foreground",
    }
  );
}

export function getFinNfeLabel(finNfe: number): string {
  switch (finNfe) {
    case 1:
      return "Normal";
    case 2:
      return "Complementar";
    case 3:
      return "Ajuste";
    case 4:
      return "Devolução";
    default:
      return `Fin ${finNfe}`;
  }
}
