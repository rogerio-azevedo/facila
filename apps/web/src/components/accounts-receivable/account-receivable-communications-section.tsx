"use client";

import {
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  MailIcon,
  MessageCircleIcon,
  SendIcon,
  XCircleIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  ensurePublicPaymentLinkAction,
  logWhatsappCommunicationAction,
  sendBillingEmailAction,
} from "@/actions/billing-communications";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  billingCommunicationChannelLabels,
  billingCommunicationKindLabels,
  billingCommunicationStatusLabels,
} from "@/schemas/billing-communications";
import type { BillingCommunicationDTO } from "@/server/dal/billing-communications";

type AccountReceivableCommunicationsSectionProps = {
  accountReceivableId: string;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  publicPaymentToken: string | null;
  billingDocumentsSentAt: Date | null;
  clientRecipients: string[];
  communications: BillingCommunicationDTO[];
};

function formatDateTimeBr(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

export function AccountReceivableCommunicationsSection({
  accountReceivableId,
  status,
  publicPaymentToken,
  billingDocumentsSentAt,
  clientRecipients,
  communications,
}: AccountReceivableCommunicationsSectionProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  const isCanceled = status === "canceled";
  const alreadySent = Boolean(billingDocumentsSentAt);

  function handleSendEmail() {
    setFeedback(null);
    startTransition(async () => {
      const result = await sendBillingEmailAction({
        accountReceivableId,
        kind: alreadySent ? "manual_resend" : "invoice_package",
      });
      setFeedback({
        kind: result.success ? "success" : "error",
        text: result.message ?? (result.success ? "E-mail enviado!" : "Falha ao enviar e-mail."),
      });
      router.refresh();
    });
  }

  function handleCopyPublicLink() {
    setFeedback(null);
    startTransition(async () => {
      const result = await ensurePublicPaymentLinkAction(accountReceivableId);
      if (!result.success || !result.publicUrl) {
        setFeedback({
          kind: "error",
          text: result.error ?? "Não foi possível gerar o link público da 2ª via.",
        });
        return;
      }

      try {
        await navigator.clipboard.writeText(result.publicUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2500);
        setFeedback({
          kind: "success",
          text: `Link de 2ª via copiado: ${result.publicUrl}`,
        });
      } catch {
        setFeedback({
          kind: "success",
          text: `Link de 2ª via: ${result.publicUrl}`,
        });
      }
      router.refresh();
    });
  }

  function handleSendWhatsapp() {
    setFeedback(null);
    startTransition(async () => {
      const result = await ensurePublicPaymentLinkAction(accountReceivableId);
      if (!result.success || !result.whatsappUrl) {
        setFeedback({
          kind: "error",
          text: result.error ?? "Não foi possível preparar a mensagem de WhatsApp.",
        });
        return;
      }

      window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");

      await logWhatsappCommunicationAction({
        accountReceivableId,
        recipient: result.recipientLabel ?? "Cliente via WhatsApp",
        kind: alreadySent ? "manual_resend" : "invoice_package",
      });

      setFeedback({
        kind: "success",
        text: "WhatsApp aberto com o resumo da cobrança e envio registrado no histórico.",
      });
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <MailIcon className="size-4 text-primary" aria-hidden="true" />
              Envio de cobrança, 2ª Via &amp; Comunicações
            </CardTitle>
            <CardDescription>
              {billingDocumentsSentAt
                ? `Último envio registrado em ${formatDateTimeBr(billingDocumentsSentAt)}.`
                : "Envie Boleto + Pix + DANFSe + XML por e-mail (Zoho SMTP) ou compartilhe o link da 2ª via."}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isCanceled || isPending || clientRecipients.length === 0}
              onClick={handleSendEmail}
            >
              <SendIcon className="mr-1.5 size-4" aria-hidden="true" />
              {isPending
                ? "Processando..."
                : alreadySent
                  ? "Reenviar por E-mail"
                  : "Enviar por E-mail"}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isCanceled || isPending}
              onClick={handleCopyPublicLink}
            >
              {copiedLink ? (
                <>
                  <CheckIcon className="mr-1.5 size-4 text-success" aria-hidden="true" />
                  Link copiado
                </>
              ) : (
                <>
                  <CopyIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Copiar Link 2ª Via
                </>
              )}
            </Button>

            {publicPaymentToken ? (
              <Button asChild size="sm" variant="outline">
                <a
                  href={`/cobranca/${encodeURIComponent(publicPaymentToken)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLinkIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Abrir 2ª Via
                </a>
              </Button>
            ) : null}

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isCanceled || isPending}
              onClick={handleSendWhatsapp}
            >
              <MessageCircleIcon className="mr-1.5 size-4" aria-hidden="true" />
              Cobrar no WhatsApp
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs">
          <span className="font-medium text-foreground">Destinatários financeiros: </span>
          {clientRecipients.length > 0 ? (
            <span className="text-muted-foreground">{clientRecipients.join(", ")}</span>
          ) : (
            <span className="text-warning">
              Nenhum e-mail financeiro cadastrado no cliente. Edite o cadastro do cliente para
              habilitar envios por e-mail.
            </span>
          )}
        </div>

        {feedback ? (
          <div
            className={`rounded-md border px-3 py-2 text-xs ${
              feedback.kind === "success"
                ? "border-success/30 bg-success-soft text-success"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {communications.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Nenhuma comunicação enviada para este título até o momento.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-36">Data / Hora</TableHead>
                  <TableHead className="w-28">Canal</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Destinatário</TableHead>
                  <TableHead className="w-28">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {communications.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {formatDateTimeBr(item.sentAt)}
                    </TableCell>
                    <TableCell className="text-xs">
                      {billingCommunicationChannelLabels[item.channel]}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="font-medium text-foreground">
                        {billingCommunicationKindLabels[item.kind]}
                      </span>
                      {item.errorMessage ? (
                        <span className="mt-0.5 block text-[11px] text-destructive">
                          {item.errorMessage}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">
                      {item.recipient}
                    </TableCell>
                    <TableCell>
                      {item.status === "sent" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                          <CheckCircle2Icon className="size-3" aria-hidden="true" />
                          {billingCommunicationStatusLabels[item.status]}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                          <XCircleIcon className="size-3" aria-hidden="true" />
                          {billingCommunicationStatusLabels[item.status]}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
