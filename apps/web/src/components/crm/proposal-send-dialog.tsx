"use client";

import { useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileDownIcon,
  MailIcon,
  MessageCircleIcon,
  SendIcon,
} from "lucide-react";

import {
  logCrmProposalWhatsappSendAction,
  sendCrmProposalEmailAction,
} from "@/actions/crm-proposal-communications";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildWhatsappUrl, interpolateWhatsappTemplate } from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";

export type ProposalSendContactOption = {
  name: string;
  email: string | null;
  phone: string | null;
  roleTitle?: string | null;
};

type ProposalSendDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  proposal: {
    id: string;
    code: string;
    title: string;
    publicToken: string;
    totalOneTimeAmount: number;
    totalMrrAmount: number;
    validUntil: string | null;
  };
  customer: {
    name: string;
    email: string | null;
    phone: string | null;
  };
  contacts: ProposalSendContactOption[];
  companyName: string;
  sellerName: string;
  emailConfigured: boolean;
  defaultEmailSubject: string;
  defaultEmailBody: string;
  onSent?: (feedback: string) => void;
};

function formatTotalSummary(oneTime: number, mrr: number): string {
  const parts: string[] = [];
  if (oneTime > 0) parts.push(formatCurrency(oneTime));
  if (mrr > 0) parts.push(`${formatCurrency(mrr)}/mês`);
  return parts.join(" + ") || "Sob consulta";
}

function formatYmdBr(ymd: string | null): string {
  if (!ymd) return "";
  const [y, m, d] = ymd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

export function ProposalSendDialog({
  open,
  onOpenChange,
  proposal,
  customer,
  contacts,
  companyName,
  sellerName,
  emailConfigured,
  defaultEmailSubject,
  defaultEmailBody,
  onSent,
}: ProposalSendDialogProps) {
  const [tab, setTab] = useState<"email" | "whatsapp">("email");
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const primaryContact = contacts[0] ?? null;
  const initialEmail = primaryContact?.email || customer.email || "";
  const initialPhone = primaryContact?.phone || customer.phone || "";
  const contactDisplayName = primaryContact?.name || customer.name;
  const valorResumo = formatTotalSummary(proposal.totalOneTimeAmount, proposal.totalMrrAmount);
  const validadeResumo = formatYmdBr(proposal.validUntil);

  const publicLinkPath = `/proposta/${proposal.publicToken}`;
  const fullPublicLink =
    typeof window !== "undefined" ? `${window.location.origin}${publicLinkPath}` : publicLinkPath;

  const [recipientsInput, setRecipientsInput] = useState(initialEmail);
  const [subject, setSubject] = useState(() =>
    interpolateWhatsappTemplate(defaultEmailSubject, {
      contato: contactDisplayName,
      empresaCliente: customer.name,
      vendedor: sellerName,
      empresa: companyName,
      propostaCodigo: proposal.code,
      propostaTitulo: proposal.title,
      valor: valorResumo,
      validade: validadeResumo,
    }),
  );
  const [emailBody, setEmailBody] = useState(() =>
    interpolateWhatsappTemplate(defaultEmailBody, {
      contato: contactDisplayName,
      empresaCliente: customer.name,
      vendedor: sellerName,
      empresa: companyName,
      propostaCodigo: proposal.code,
      propostaTitulo: proposal.title,
      valor: valorResumo,
      validade: validadeResumo,
    }),
  );
  const [includePdf, setIncludePdf] = useState(false);
  const [followUpDays, setFollowUpDays] = useState<string>("2");

  const [waPhone, setWaPhone] = useState(initialPhone);
  const [waMessage, setWaMessage] = useState(
    () =>
      `Olá ${contactDisplayName}! Aqui é ${sellerName} da ${companyName}.\n\nSegue a nossa proposta / orçamento ${proposal.code} (${valorResumo}) para sua avaliação e aprovação online:\n{{link}}\n\nQualquer dúvida, estou à disposição!`,
  );

  const resolvedWaMessage = waMessage.replaceAll("{{link}}", fullPublicLink);
  const waHref = buildWhatsappUrl(waPhone, resolvedWaMessage);

  const suggestedEmails = [
    ...new Set(
      [
        ...contacts.map((c) => c.email).filter((e): e is string => Boolean(e)),
        ...(customer.email ? [customer.email] : []),
      ].map((e) => e.trim()),
    ),
  ];

  function appendEmailRecipient(email: string) {
    const existing = recipientsInput
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.some((e) => e.toLowerCase() === email.toLowerCase())) {
      setRecipientsInput([...existing, email].join(", "));
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(fullPublicLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  function handleSendEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const recipients = recipientsInput
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (recipients.length === 0) {
      setError("Informe ao menos um e-mail de destinatário.");
      return;
    }

    startTransition(async () => {
      const res = await sendCrmProposalEmailAction({
        proposalId: proposal.id,
        recipients,
        subject,
        message: emailBody,
        includePdfAttachment: includePdf,
        scheduleFollowUpDays: Number(followUpDays) > 0 ? Number(followUpDays) : null,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      const msg = `Orçamento ${proposal.code} enviado por e-mail para ${res.recipients.join(", ")}!`;
      setSuccessMsg(msg);
      onSent?.(msg);
    });
  }

  function handleSendWhatsapp() {
    if (!waHref) {
      setError("Informe um número de WhatsApp válido com DDD.");
      return;
    }
    setError(null);
    setSuccessMsg(null);
    window.open(waHref, "_blank", "noopener,noreferrer");

    startTransition(async () => {
      const res = await logCrmProposalWhatsappSendAction({
        proposalId: proposal.id,
        recipient: `${contactDisplayName} (${waPhone})`,
        messagePreview: resolvedWaMessage.slice(0, 500),
        scheduleFollowUpDays: Number(followUpDays) > 0 ? Number(followUpDays) : null,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      const msg = `WhatsApp aberto e envio de ${proposal.code} registrado no histórico!`;
      setSuccessMsg(msg);
      onSent?.(msg);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-navy">
            <SendIcon className="size-4 text-primary" aria-hidden="true" />
            Enviar Proposta / Orçamento · {proposal.code}
          </DialogTitle>
          <DialogDescription>
            Envie diretamente pelo Facila com link interativo para o cliente visualizar e aprovar
            online — sem precisar baixar PDF nem usar ferramenta externa.
          </DialogDescription>
        </DialogHeader>

        {/* Seletor de Canal */}
        <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              setTab("email");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              tab === "email"
                ? "bg-card text-navy shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MailIcon className="size-3.5 text-primary" />
            E-mail Nativo (Sistema)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("whatsapp");
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              tab === "whatsapp"
                ? "bg-card text-navy shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MessageCircleIcon className="size-3.5 text-success" />
            WhatsApp &amp; Link Interativo
          </button>
        </div>

        {tab === "email" ? (
          <form onSubmit={handleSendEmail} className="space-y-3.5">
            {!emailConfigured ? (
              <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft/50 p-3 text-xs text-warning">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-semibold">Servidor SMTP não configurado</p>
                  <p className="text-muted-foreground">
                    Configure as variáveis SMTP no ambiente para disparar e-mails pelo sistema, ou
                    utilize a aba <strong>WhatsApp &amp; Link Interativo</strong> ao lado.
                  </p>
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="sendPropRecipients" className="text-xs">
                Para (separe múltiplos e-mails por vírgula) *
              </Label>
              <Input
                id="sendPropRecipients"
                value={recipientsInput}
                onChange={(e) => setRecipientsInput(e.target.value)}
                placeholder="cliente@empresa.com.br, compras@empresa.com.br"
                required
              />
              {suggestedEmails.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {suggestedEmails.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => appendEmailRecipient(em)}
                      className="rounded-full border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    >
                      + {em}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sendPropSubject" className="text-xs">
                Assunto *
              </Label>
              <Input
                id="sendPropSubject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sendPropBody" className="text-xs">
                Mensagem (o botão do Link Interativo e o resumo de valores entram automaticamente) *
              </Label>
              <textarea
                id="sendPropBody"
                rows={4}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                required
                className="w-full rounded-md border bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="grid gap-3 rounded-lg border bg-muted/25 p-3 sm:grid-cols-2">
              <label className="flex items-start gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={includePdf}
                  onChange={(e) => setIncludePdf(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong>Anexar também PDF</strong>
                  <span className="block text-[11px] text-muted-foreground">
                    Opcional — o cliente já recebe o link interativo com download de PDF.
                  </span>
                </span>
              </label>

              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">
                  Follow-up automático no CRM
                </Label>
                <Select value={followUpDays} onValueChange={setFollowUpDays}>
                  <SelectTrigger className="h-8 bg-card text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Não agendar agora</SelectItem>
                    <SelectItem value="1">Retornar amanhã (+1 dia)</SelectItem>
                    <SelectItem value="2">Retornar em 2 dias</SelectItem>
                    <SelectItem value="5">Retornar em 5 dias</SelectItem>
                    <SelectItem value="7">Retornar em 7 dias</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {error ? (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                {error}
              </p>
            ) : null}
            {successMsg ? (
              <p className="flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2 text-xs font-medium text-success">
                <CheckCircle2Icon className="size-4 shrink-0" />
                {successMsg}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Fechar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isPending || !emailConfigured}
                className="gap-1.5"
              >
                <SendIcon className="size-3.5" />
                {isPending ? "Enviando e-mail..." : "Enviar E-mail Agora"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            {/* Link Interativo */}
            <div className="space-y-1.5 rounded-lg border bg-accent/25 p-3">
              <Label className="text-xs font-semibold text-navy">
                Link Interativo do Orçamento (rastreia abertura e aprovação digital)
              </Label>
              <div className="flex gap-1.5">
                <Input readOnly value={fullPublicLink} className="h-8 bg-card font-mono text-[11px]" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 shrink-0 gap-1 bg-card text-xs"
                  onClick={handleCopyLink}
                >
                  {copied ? (
                    <>
                      <CheckIcon className="size-3.5 text-success" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-3.5" />
                      Copiar
                    </>
                  )}
                </Button>
                <Button size="sm" variant="outline" className="h-8 shrink-0 bg-card px-2" asChild>
                  <a href={publicLinkPath} target="_blank" rel="noopener noreferrer" title="Abrir">
                    <ExternalLinkIcon className="size-3.5" />
                  </a>
                </Button>
                <Button size="sm" variant="outline" className="h-8 shrink-0 bg-card px-2" asChild>
                  <a
                    href={`/api/public/proposals/${proposal.publicToken}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Baixar PDF"
                  >
                    <FileDownIcon className="size-3.5" />
                  </a>
                </Button>
              </div>
            </div>

            {/* Atalho WhatsApp */}
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="sendWaPhone" className="text-xs">
                    WhatsApp do contato
                  </Label>
                  <Input
                    id="sendWaPhone"
                    value={waPhone}
                    onChange={(e) => setWaPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Follow-up automático</Label>
                  <Select value={followUpDays} onValueChange={setFollowUpDays}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Não agendar</SelectItem>
                      <SelectItem value="1">Amanhã (+1 dia)</SelectItem>
                      <SelectItem value="2">Em 2 dias</SelectItem>
                      <SelectItem value="5">Em 5 dias</SelectItem>
                      <SelectItem value="7">Em 7 dias</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="sendWaMsg" className="text-xs">
                  Mensagem pré-preenchida para WhatsApp
                </Label>
                <textarea
                  id="sendWaMsg"
                  rows={4}
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-xs"
                />
              </div>

              {error ? (
                <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  {error}
                </p>
              ) : null}
              {successMsg ? (
                <p className="flex items-center gap-1.5 rounded-md bg-success-soft px-3 py-2 text-xs font-medium text-success">
                  <CheckCircle2Icon className="size-4 shrink-0" />
                  {successMsg}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                >
                  Fechar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={isPending || !waHref}
                  onClick={handleSendWhatsapp}
                  className="gap-1.5 bg-success text-primary-foreground hover:bg-success/90"
                >
                  <MessageCircleIcon className="size-3.5" />
                  Abrir WhatsApp &amp; Registrar Envio
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
