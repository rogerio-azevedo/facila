"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import {
  cancelServiceInvoiceAction,
  reconcileServiceInvoiceAction,
  recoverServiceInvoiceAction,
} from "@/actions/service-invoices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCompetenceMonth } from "@/lib/billing";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { formatServiceInvoiceNumber } from "@/lib/parse-nfse-access-key";
import {
  serviceInvoiceEnvironmentLabels,
  serviceInvoiceStatusLabels,
} from "@/schemas/service-invoices";

type ServiceInvoiceDetailSectionProps = {
  invoice: {
    id: string;
    dpsSeries: string;
    dpsNumber: number;
    environment: "homologacao" | "producao";
    status: "pending" | "authorized" | "rejected" | "canceled" | "error" | "pending_retry";
    accessKey: string | null;
    rejectionReason: string | null;
    cancelReason: string | null;
    authorizedAt: Date | null;
    canceledAt: Date | null;
    createdAt: Date;
    dpsXmlKey: string | null;
    nfseXmlKey: string | null;
    danfseKey: string | null;
    layout?: string | null;
    vServ?: string | null;
    pAliqIss?: string | null;
    vIss?: string | null;
    vRetIss?: string | null;
    vRetIrrf?: string | null;
    vRetCsll?: string | null;
    vRetCp?: string | null;
    vLiq?: string | null;
    vBcIbsCbs?: string | null;
    vIbsUf?: string | null;
    vIbsMun?: string | null;
    vCbs?: string | null;
    ibsCbsCst?: string | null;
    cClassTrib?: string | null;
  };
  accountReceivable: {
    id: string;
    description: string;
    amount: string;
    competenceDate: Date;
  };
  clientName: string;
  issuerName: string;
  signedByIssuerName?: string | null;
};

export function ServiceInvoiceDetailSection({
  invoice,
  accountReceivable,
  clientName,
  issuerName,
  signedByIssuerName,
}: ServiceInvoiceDetailSectionProps) {
  const [cancelReason, setCancelReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleCancel() {
    startTransition(async () => {
      setMessage(null);
      const result = await cancelServiceInvoiceAction({
        serviceInvoiceId: invoice.id,
        reason: cancelReason,
      });

      if ("errors" in result && result.errors) {
        setMessage(Object.values(result.errors).flat().join(", "));
        return;
      }

      if ("message" in result && result.message) {
        setMessage(result.message);
        return;
      }

      setMessage("NFS-e cancelada com sucesso.");
    });
  }

  function handleReconcile() {
    startTransition(async () => {
      setMessage(null);
      const result = await reconcileServiceInvoiceAction(invoice.id, accountReceivable.id);
      setMessage(result.message);
    });
  }

  function handleRecover() {
    startTransition(async () => {
      setMessage(null);
      const result = await recoverServiceInvoiceAction(accountReceivable.id);
      setMessage(
        result.message ??
          (result.success ? "NFS-e recuperada com sucesso." : "Falha na recuperação."),
      );
    });
  }

  const isPersistFailed = Boolean(invoice.rejectionReason?.startsWith("PERSIST_FAILED:"));
  const canReconcile = invoice.status === "pending_retry" || invoice.status === "pending";
  const displayRejectionReason = isPersistFailed
    ? "A NFS-e foi autorizada na Sefin Nacional, mas houve falha ao salvar os arquivos localmente. Clique em \"Recuperar emissão\"."
    : invoice.rejectionReason;

  const hasFiscalSnapshot = Boolean(
    invoice.vIss ||
      invoice.vRetIss ||
      invoice.vRetIrrf ||
      invoice.vRetCsll ||
      invoice.vRetCp ||
      invoice.vLiq ||
      invoice.vBcIbsCbs ||
      invoice.ibsCbsCst,
  );
  const totalIbs =
    (invoice.vIbsUf ? Number(invoice.vIbsUf) : 0) +
    (invoice.vIbsMun ? Number(invoice.vIbsMun) : 0);

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div>
        <h3 className="text-base font-semibold">
          NFS-e {formatServiceInvoiceNumber(invoice)}
        </h3>
        <p className="text-sm text-muted-foreground">
          {serviceInvoiceStatusLabels[invoice.status]} ·{" "}
          {serviceInvoiceEnvironmentLabels[invoice.environment]}
          {invoice.layout ? ` · Layout ${invoice.layout.toUpperCase()}` : ""}
        </p>
      </div>

      <div className="grid gap-2 text-sm md:grid-cols-2">
        <p>
          <span className="text-muted-foreground">Cliente:</span> {clientName}
        </p>
        <p>
          <span className="text-muted-foreground">Emissor:</span> {issuerName}
        </p>
        {signedByIssuerName ? (
          <p>
            <span className="text-muted-foreground">Assinada por (Procurador RFB):</span>{" "}
            {signedByIssuerName}
          </p>
        ) : null}
        <p>
          <span className="text-muted-foreground">Competência:</span>{" "}
          {formatCompetenceMonth(accountReceivable.competenceDate)}
        </p>
        <p>
          <span className="text-muted-foreground">Valor:</span>{" "}
          {formatCurrency(accountReceivable.amount)}
        </p>
        <p>
          <span className="text-muted-foreground">Descrição:</span>{" "}
          {accountReceivable.description}
        </p>
        <p>
          <span className="text-muted-foreground">Criada em:</span>{" "}
          {formatDate(invoice.createdAt)}
        </p>
        {invoice.authorizedAt ? (
          <p>
            <span className="text-muted-foreground">Autorizada em:</span>{" "}
            {formatDate(invoice.authorizedAt)}
          </p>
        ) : null}
        {invoice.canceledAt ? (
          <p>
            <span className="text-muted-foreground">Cancelada em:</span>{" "}
            {formatDate(invoice.canceledAt)}
          </p>
        ) : null}
      </div>

      {invoice.accessKey ? (
        <p className="break-all text-sm">
          <span className="text-muted-foreground">Chave de acesso:</span> {invoice.accessKey}
        </p>
      ) : null}

      {hasFiscalSnapshot ? (
        <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Resumo fiscal da NFS-e
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {invoice.vLiq ? (
              <p>
                <span className="text-muted-foreground">Valor líquido:</span>{" "}
                <strong className="font-medium">{formatCurrency(invoice.vLiq)}</strong>
              </p>
            ) : null}
            {invoice.vIss ? (
              <p>
                <span className="text-muted-foreground">ISS:</span> {formatCurrency(invoice.vIss)}
                {invoice.pAliqIss ? ` (${Number(invoice.pAliqIss).toFixed(2)}%)` : ""}
              </p>
            ) : null}
            {invoice.vRetIss && Number(invoice.vRetIss) > 0 ? (
              <p>
                <span className="text-muted-foreground">ISS retido:</span>{" "}
                {formatCurrency(invoice.vRetIss)}
              </p>
            ) : null}
            {invoice.vRetIrrf && Number(invoice.vRetIrrf) > 0 ? (
              <p>
                <span className="text-muted-foreground">IRRF retido:</span>{" "}
                {formatCurrency(invoice.vRetIrrf)}
              </p>
            ) : null}
            {invoice.vRetCsll && Number(invoice.vRetCsll) > 0 ? (
              <p>
                <span className="text-muted-foreground">CSRF retida:</span>{" "}
                {formatCurrency(invoice.vRetCsll)}
              </p>
            ) : null}
            {invoice.vRetCp && Number(invoice.vRetCp) > 0 ? (
              <p>
                <span className="text-muted-foreground">INSS/CP retido:</span>{" "}
                {formatCurrency(invoice.vRetCp)}
              </p>
            ) : null}
            {invoice.ibsCbsCst ? (
              <p>
                <span className="text-muted-foreground">IBS/CBS:</span> CST {invoice.ibsCbsCst}
                {invoice.cClassTrib ? ` · ${invoice.cClassTrib}` : ""}
              </p>
            ) : null}
            {invoice.vBcIbsCbs ? (
              <p>
                <span className="text-muted-foreground">Base IBS/CBS:</span>{" "}
                {formatCurrency(invoice.vBcIbsCbs)}
                {totalIbs > 0 ? ` · IBS ${formatCurrency(totalIbs)}` : ""}
                {invoice.vCbs && Number(invoice.vCbs) > 0
                  ? ` · CBS ${formatCurrency(invoice.vCbs)}`
                  : ""}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {displayRejectionReason ? (
        <p className="text-sm text-destructive">{displayRejectionReason}</p>
      ) : null}

      {canReconcile || isPersistFailed ? (
        <div className="flex flex-wrap gap-2">
          {canReconcile ? (
            <Button type="button" disabled={pending} onClick={handleReconcile}>
              {pending ? "Conferindo..." : "Conferir na Sefin"}
            </Button>
          ) : null}
          {isPersistFailed ? (
            <Button type="button" variant="outline" disabled={pending} onClick={handleRecover}>
              {pending ? "Recuperando..." : "Recuperar emissão"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {invoice.cancelReason ? (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium">Motivo do cancelamento:</span> {invoice.cancelReason}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {invoice.nfseXmlKey ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/api/service-invoices/${invoice.id}/file?kind=nfse`}>XML NFS-e</Link>
          </Button>
        ) : null}
        {invoice.danfseKey || invoice.nfseXmlKey ? (
          <Button asChild size="sm" variant="outline">
            <a
              href={`/api/service-invoices/${invoice.id}/file?kind=danfse`}
              target="_blank"
              rel="noopener noreferrer"
            >
              DANFSe
            </a>
          </Button>
        ) : null}
        {invoice.dpsXmlKey ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`/api/service-invoices/${invoice.id}/file?kind=dps`}>XML DPS</Link>
          </Button>
        ) : null}
        <Button asChild size="sm" variant="outline">
          <Link href={`/accounts-receivable/${accountReceivable.id}`}>Ver conta a receber</Link>
        </Button>
      </div>

      {invoice.status === "authorized" ? (
        <div className="grid gap-2 md:grid-cols-[1fr_auto] md:items-end">
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Motivo do cancelamento</Label>
            <Input
              id="cancel-reason"
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              placeholder="Descreva o motivo (mín. 15 caracteres)"
            />
          </div>
          <Button type="button" variant="destructive" disabled={pending} onClick={handleCancel}>
            Cancelar NFS-e
          </Button>
        </div>
      ) : null}

      {message ? <p className="text-sm text-muted-foreground">{message}</p> : null}
    </div>
  );
}
