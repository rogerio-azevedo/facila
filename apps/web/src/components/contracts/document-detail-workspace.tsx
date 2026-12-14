"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  BanIcon,
  CameraIcon,
  CheckCircle2Icon,
  ClockIcon,
  CopyIcon,
  ExternalLinkIcon,
  FileDownIcon,
  FileUpIcon,
  MailIcon,
  MessageCircleIcon,
  PenLineIcon,
  PlusIcon,
  SaveIcon,
  ScaleIcon,
  SendIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserCheckIcon,
} from "lucide-react";

import { remindContractSignerAction } from "@/actions/contract-document-communications";
import {
  addContractDocumentSignerAction,
  removeContractDocumentSignerAction,
  signAsContractorOneClickAction,
} from "@/actions/contract-document-signers";
import {
  cancelContractDocumentAction,
  sendDocumentForSignatureAction,
  updateContractDocumentDraftAction,
} from "@/actions/contract-documents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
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
import { buildWhatsappSigningWebUrl } from "@/lib/contract-document-email";
import {
  CONTRACT_DOCUMENT_KIND_LABELS,
  CONTRACT_DOCUMENT_STATUS_LABELS,
  type ContractDocumentKind,
  type ContractDocumentStatus,
} from "@/schemas/contract-documents";
import {
  CONTRACT_SIGNER_ROLE_LABELS,
  CONTRACT_SIGNER_STATUS_LABELS,
  type ContractSignerRole,
  type ContractSignerStatus,
} from "@/schemas/contract-document-signers";
import type { TiptapDocJson } from "@/server/db/schema/contract-templates";

const ContractRichEditor = dynamic(
  () =>
    import("@/components/contracts/contract-rich-editor").then((m) => m.ContractRichEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[380px] items-center justify-center rounded-lg border bg-card text-sm text-muted-foreground">
        Carregando editor...
      </div>
    ),
  },
);

type SignerItem = {
  id: string;
  role: ContractSignerRole;
  roleLabel: string | null;
  name: string;
  email: string;
  phoneWhatsapp: string | null;
  documentCpf: string | null;
  authMethod: string;
  hasKycEvidence: boolean;
  signOrder: number;
  status: ContractSignerStatus;
  publicToken: string;
  signingUrl: string;
  viewCount: number;
  signedAt: string | null;
  signedIp: string | null;
  rejectionReason: string | null;
};

type EventItem = {
  id: string;
  eventType: string;
  actorLabel: string | null;
  summary: string;
  ipAddress: string | null;
  eventHash: string;
  occurredAt: string;
};

type DocumentDetailWorkspaceProps = {
  canManage: boolean;
  canAuditKyc?: boolean;
  companyName: string;
  document: {
    id: string;
    code: string;
    title: string;
    kind: ContractDocumentKind;
    sourceMode: "template" | "external_pdf";
    status: ContractDocumentStatus;
    contractId: string | null;
    contractName: string | null;
    clientId: string | null;
    clientName: string | null;
    signingOrderMode: string;
    autoActivateContractOnSign: boolean;
    editorContentJson: TiptapDocJson | null;
    renderedHtml: string | null;
    originalFileName: string | null;
    originalSha256: string | null;
    signedFileName: string | null;
    signedSha256: string | null;
    padesSealed?: boolean;
    padesSignerCn?: string | null;
    tsaProvider?: string | null;
    tsaTimestampedAt?: string | null;
    hasTsaToken?: boolean;
    verificationCode: string;
    verificationUrl: string;
    sentAt: string | null;
    expiresAt: string | null;
    completedAt: string | null;
    cancelReason: string | null;
  };
  signers: SignerItem[];
  events: EventItem[];
  chainValid: boolean;
};

const STATUS_BADGE: Record<ContractDocumentStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  in_review: "bg-sky text-navy",
  pending_signature: "bg-warning-soft text-warning",
  partially_signed: "bg-sky text-navy",
  signed: "bg-success-soft text-success",
  rejected: "bg-destructive/10 text-destructive",
  expired: "bg-muted text-muted-foreground",
  canceled: "bg-destructive/10 text-destructive",
};

const SIGNER_BADGE: Record<ContractSignerStatus, string> = {
  pending: "bg-muted text-muted-foreground",
  invited: "bg-warning-soft text-warning",
  viewed: "bg-sky text-navy",
  otp_verified: "bg-sky text-navy",
  signed: "bg-success-soft text-success",
  rejected: "bg-destructive/10 text-destructive",
};

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function DocumentDetailWorkspace({
  canManage,
  canAuditKyc = false,
  companyName,
  document: doc,
  signers,
  events,
  chainValid,
}: DocumentDetailWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const isDraft = doc.status === "draft" || doc.status === "in_review";
  const isWaiting = doc.status === "pending_signature" || doc.status === "partially_signed";
  const isSigned = doc.status === "signed";

  const [editorJson, setEditorJson] = useState<TiptapDocJson>(
    doc.editorContentJson ?? { type: "doc", content: [] },
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "warn" | "err"; text: string } | null>(
    null,
  );

  // Novo signatário
  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState("");
  const [signerPhone, setSignerPhone] = useState("");
  const [signerCpf, setSignerCpf] = useState("");
  const [signerRole, setSignerRole] = useState<ContractSignerRole>("client");
  const [signerRoleLabel, setSignerRoleLabel] = useState("");
  const [signerOrder, setSignerOrder] = useState(String(signers.length + 1));
  const [signerAuthMethod, setSignerAuthMethod] = useState<"email_otp" | "email_otp_selfie">(
    "email_otp",
  );

  // Modal de contra-assinatura rápida (Contratada 1-clique)
  const [quickSignTarget, setQuickSignTarget] = useState<SignerItem | null>(null);
  const [quickSignName, setQuickSignName] = useState("");
  const [quickSignCpf, setQuickSignCpf] = useState("");

  // Upload PDF externo
  const [uploadingPdf, setUploadingPdf] = useState(false);

  // Cancelamento
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  function handleSaveDraft() {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateContractDocumentDraftAction(doc.id, {
        editorContentJson: editorJson,
      });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Erro ao salvar rascunho." });
        return;
      }
      setFeedback({ kind: "ok", text: "Rascunho salvo com sucesso." });
      router.refresh();
    });
  }

  async function handleUploadExternalPdf(file: File) {
    setUploadingPdf(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const resp = await fetch(`/api/contracts/documents/${doc.id}/external-pdf`, {
        method: "POST",
        body: fd,
      });
      const json = (await resp.json()) as { success?: boolean; error?: string };
      if (!resp.ok || !json.success) {
        setFeedback({ kind: "err", text: json.error ?? "Erro ao subir PDF." });
        return;
      }
      setFeedback({ kind: "ok", text: `PDF "${file.name}" anexado e validado com SHA-256.` });
      router.refresh();
    } catch {
      setFeedback({ kind: "err", text: "Falha de conexão ao enviar PDF." });
    } finally {
      setUploadingPdf(false);
    }
  }

  function handleAddSigner(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await addContractDocumentSignerAction(doc.id, {
        name: signerName,
        email: signerEmail,
        phoneWhatsapp: signerPhone || null,
        documentCpf: signerCpf || null,
        role: signerRole,
        roleLabel: signerRoleLabel || null,
        signOrder: Number(signerOrder) || signers.length + 1,
        authMethod: signerAuthMethod,
      });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Não foi possível adicionar o signatário." });
        return;
      }
      setSignerName("");
      setSignerEmail("");
      setSignerPhone("");
      setSignerCpf("");
      setSignerRoleLabel("");
      setSignerOrder(String(signers.length + 2));
      setFeedback({ kind: "ok", text: "Signatário adicionado ao envelope." });
      router.refresh();
    });
  }

  function handleRemoveSigner(signerId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await removeContractDocumentSignerAction(doc.id, signerId);
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Erro ao remover signatário." });
        return;
      }
      router.refresh();
    });
  }

  function handleFreezeAndSend() {
    if (
      !window.confirm(
        "Ao enviar para assinatura, o texto e o PDF serão congelados de forma imutável (SHA-256) e os convites serão disparados. Continuar?",
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await sendDocumentForSignatureAction(doc.id, { sendEmails: true });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Erro ao enviar documento." });
        return;
      }
      if (res.emailWarning) {
        setFeedback({ kind: "warn", text: res.emailWarning });
      } else {
        setFeedback({
          kind: "ok",
          text: `Documento congelado e enviado para ${res.invitedCount} signatário(s)!`,
        });
      }
      router.refresh();
    });
  }

  function handleRemindEmail(signerId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await remindContractSignerAction({
        documentId: doc.id,
        signerId,
        channel: "email",
      });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Falha ao enviar lembrete." });
        return;
      }
      setFeedback({ kind: "ok", text: "Lembrete enviado por e-mail e registrado na auditoria." });
      router.refresh();
    });
  }

  function handleShareWhatsapp(signer: SignerItem) {
    const url = buildWhatsappSigningWebUrl({
      phone: signer.phoneWhatsapp,
      signerName: signer.name,
      companyName,
      documentCode: doc.code,
      documentTitle: doc.title,
      signingUrl: signer.signingUrl,
      isReminder: true,
    });
    window.open(url, "_blank", "noopener,noreferrer");
    startTransition(async () => {
      await remindContractSignerAction({
        documentId: doc.id,
        signerId: signer.id,
        channel: "whatsapp_link",
      });
      router.refresh();
    });
  }

  async function handleCopyLink(id: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard fallback
    }
  }

  function handleCancelEnvelope(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelContractDocumentAction(doc.id, { reason: cancelReason });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Não foi possível cancelar." });
        return;
      }
      setShowCancelBox(false);
      setCancelReason("");
      setFeedback({ kind: "warn", text: "Envelope cancelado e registrado na trilha de auditoria." });
      router.refresh();
    });
  }

  function openQuickSignModal(signer: SignerItem) {
    setQuickSignTarget(signer);
    setQuickSignName(signer.name);
    setQuickSignCpf(signer.documentCpf ?? "");
  }

  function handleQuickSignSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!quickSignTarget) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await signAsContractorOneClickAction({
        documentId: doc.id,
        signerId: quickSignTarget.id,
        signerName: quickSignName,
        documentCpf: quickSignCpf,
        signatureDisplayText: quickSignName,
      });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Não foi possível assinar." });
        return;
      }
      setQuickSignTarget(null);
      setFeedback({
        kind: "ok",
        text: res.documentCompleted
          ? "Contra-assinatura registrada! Todas as partes assinaram e o PDF final foi selado."
          : "Contra-assinatura da Contratada registrada na trilha de auditoria!",
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {/* Barra de resumo do documento */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-navy px-2 py-0.5 font-mono text-xs font-semibold text-primary-foreground">
                {doc.code}
              </span>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[doc.status]}`}
              >
                {CONTRACT_DOCUMENT_STATUS_LABELS[doc.status]}
              </span>
              <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
                {CONTRACT_DOCUMENT_KIND_LABELS[doc.kind]}
              </span>
              {doc.sourceMode === "external_pdf" ? (
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                  PDF Externo
                </span>
              ) : null}
              {doc.padesSealed ? (
                <span
                  title={doc.padesSignerCn ?? "Selado com Certificado Digital A1 ICP-Brasil"}
                  className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success"
                >
                  <ShieldCheckIcon className="size-3" />
                  PAdES ICP-Brasil
                </span>
              ) : null}
              {doc.hasTsaToken ? (
                <span
                  title={
                    doc.tsaProvider
                      ? `Carimbo RFC 3161 emitido por ${doc.tsaProvider}`
                      : "Carimbo do Tempo RFC 3161 aplicado"
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-sky px-2.5 py-0.5 text-[11px] font-semibold text-navy"
                >
                  <ClockIcon className="size-3 text-primary" />
                  Carimbo RFC 3161
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {doc.clientName ? (
                <span>
                  Cliente: <strong className="text-foreground">{doc.clientName}</strong>
                </span>
              ) : null}
              {doc.contractId && doc.contractName ? (
                <span>
                  Contrato:{" "}
                  {canManage ? (
                    <Link
                      href={`/contracts/${doc.contractId}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {doc.contractName}
                    </Link>
                  ) : (
                    <strong className="text-foreground">{doc.contractName}</strong>
                  )}
                </span>
              ) : null}
              <span>
                Verificação:{" "}
                <Link
                  href={`/verificar/${doc.verificationCode}`}
                  target="_blank"
                  className="font-mono font-medium text-primary hover:underline"
                >
                  {doc.verificationCode}
                </Link>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <a
                href={`/api/contracts/documents/${doc.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileDownIcon className="size-4" />
                {isSigned ? "Baixar PDF Assinado" : isDraft ? "Prévia PDF" : "Ver PDF Congelado"}
              </a>
            </Button>

            {isSigned ? (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/verificar/${doc.verificationCode}`} target="_blank">
                  <ShieldCheckIcon className="size-4 text-success" />
                  Validar Autenticidade
                </Link>
              </Button>
            ) : null}

            {doc.hasTsaToken ? (
              <Button size="sm" variant="outline" asChild>
                <a
                  href={`/api/public/contracts/verify/${encodeURIComponent(doc.verificationCode)}/tsa-token`}
                  download
                >
                  <ClockIcon className="size-4 text-primary" />
                  Baixar .tsr
                </a>
              </Button>
            ) : null}

            <Button size="sm" variant="outline" asChild>
              <a
                href="/verificar/validade-juridica"
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir ou baixar a Declaração de Validade Jurídica para enviar ao cliente"
              >
                <ScaleIcon className="size-4 text-primary" />
                Validade Jurídica
              </a>
            </Button>

            {canManage && isDraft ? (
              <Button size="sm" onClick={handleFreezeAndSend} disabled={isPending}>
                <SendIcon className="size-4" />
                {isPending ? "Congelando..." : "Congelar e Enviar para Assinatura"}
              </Button>
            ) : null}

            {canManage && isWaiting ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setShowCancelBox((v) => !v)}
                className="text-destructive hover:text-destructive"
              >
                <BanIcon className="size-4" />
                Cancelar
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {feedback ? (
        <div
          className={
            feedback.kind === "ok"
              ? "rounded-lg border border-success/40 bg-success-soft px-4 py-3 text-sm text-success"
              : feedback.kind === "warn"
                ? "rounded-lg border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-warning"
                : "rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          }
        >
          {feedback.text}
        </div>
      ) : null}

      {showCancelBox ? (
        <Card className="border-destructive/40">
          <CardContent className="p-4">
            <form onSubmit={handleCancelEnvelope} className="space-y-3">
              <Label htmlFor="cancel-reason" className="text-xs font-semibold text-destructive">
                Motivo do cancelamento do envelope *
              </Label>
              <Input
                id="cancel-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex.: Ajuste de valor solicitado pelo cliente — será emitida nova revisão"
                required
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowCancelBox(false)}
                >
                  Fechar
                </Button>
                <Button type="submit" size="sm" variant="destructive" disabled={isPending}>
                  Confirmar cancelamento
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Grid principal: Signatários + Conteúdo/PDF */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Coluna esquerda: Editor (se rascunho) ou Visualização imutável */}
        <div className="space-y-4">
          {doc.sourceMode === "external_pdf" ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-navy">Documento PDF Anexado</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {canManage && isDraft ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed bg-muted/20 p-4">
                    <div className="text-xs">
                      <p className="font-medium text-foreground">
                        {doc.originalFileName || "Nenhum PDF enviado ainda"}
                      </p>
                      <p className="text-muted-foreground">
                        {doc.originalSha256
                          ? `SHA-256: ${doc.originalSha256}`
                          : "Envie um arquivo PDF de até 20 MB para liberar o envio para assinatura."}
                      </p>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted">
                      <FileUpIcon className="size-3.5 text-primary" />
                      {uploadingPdf ? "Enviando..." : doc.originalFileName ? "Substituir PDF" : "Selecionar PDF"}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        disabled={uploadingPdf}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleUploadExternalPdf(f);
                        }}
                      />
                    </label>
                  </div>
                ) : null}

                {doc.originalFileName ? (
                  <iframe
                    src={`/api/contracts/documents/${doc.id}/pdf`}
                    title={doc.title}
                    className="h-[620px] w-full rounded-lg border bg-muted/20"
                  />
                ) : null}
              </CardContent>
            </Card>
          ) : isDraft && canManage ? (
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle className="text-base text-navy">
                    Texto da Minuta (Editável antes do envio)
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Ajustes feitos aqui afetam somente este documento. Ao clicar em &ldquo;Congelar
                    e Enviar&rdquo;, todas as variáveis são substituídas definitivamente.
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={handleSaveDraft} disabled={isPending}>
                  <SaveIcon className="size-4" />
                  {isPending ? "Salvando..." : "Salvar texto"}
                </Button>
              </CardHeader>
              <CardContent>
                <ContractRichEditor
                  value={editorJson}
                  onChange={setEditorJson}
                  showVariableSidebar={false}
                  minHeightClass="min-h-[420px]"
                />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base text-navy">
                  Documento Congelado (Imutável)
                </CardTitle>
                {doc.originalSha256 ? (
                  <p className="font-mono text-[11px] text-muted-foreground">
                    SHA-256 original: {doc.originalSha256}
                    {doc.signedSha256 ? ` · SHA-256 final: ${doc.signedSha256}` : ""}
                  </p>
                ) : null}
              </CardHeader>
              <CardContent>
                {doc.renderedHtml ? (
                  <div
                    className="max-h-[680px] overflow-y-auto rounded-lg border bg-background/50 p-6 text-sm leading-relaxed text-foreground [&_h1]:mb-3 [&_h1]:text-center [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-navy [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-navy [&_p]:mb-2.5 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:text-xs [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold"
                    dangerouslySetInnerHTML={{ __html: doc.renderedHtml }}
                  />
                ) : (
                  <iframe
                    src={`/api/contracts/documents/${doc.id}/pdf`}
                    title={doc.title}
                    className="h-[620px] w-full rounded-lg border"
                  />
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Coluna direita: Signatários + Trilha de Auditoria */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <UserCheckIcon className="size-4 text-primary" />
                Signatários ({signers.filter((s) => s.status === "signed").length}/{signers.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Ordem:{" "}
                <strong className="text-foreground">
                  {doc.signingOrderMode === "sequential" ? "Sequencial" : "Paralela"}
                </strong>
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              {signers.length === 0 ? (
                <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                  Adicione os signatários (Contratada, Cliente, Testemunhas) abaixo.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {signers.map((signer) => (
                    <div key={signer.id} className="space-y-2 rounded-lg border bg-background/60 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                              #{signer.signOrder}
                            </span>
                            <p className="truncate text-sm font-semibold text-foreground">
                              {signer.name}
                            </p>
                          </div>
                          <p className="truncate text-xs text-muted-foreground">{signer.email}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {signer.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[signer.role]}
                            {signer.authMethod === "email_otp_selfie"
                              ? " · KYC (Selfie + RG/CNH)"
                              : ""}
                            {signer.viewCount > 0 ? ` · ${signer.viewCount} acesso(s)` : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <span
                            className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${SIGNER_BADGE[signer.status]}`}
                          >
                            {CONTRACT_SIGNER_STATUS_LABELS[signer.status]}
                          </span>
                          {canManage && isDraft ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-6 px-1.5"
                              onClick={() => handleRemoveSigner(signer.id)}
                            >
                              <Trash2Icon className="size-3.5 text-destructive" />
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      {signer.signedAt ? (
                        <div className="space-y-1.5">
                          <p className="flex items-center gap-1.5 text-[11px] text-success">
                            <CheckCircle2Icon className="size-3.5" />
                            Assinado em {fmtDateTime(signer.signedAt)}
                            {signer.signedIp ? ` (IP ${signer.signedIp})` : ""}
                          </p>
                          {canAuditKyc && signer.hasKycEvidence ? (
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[11px]"
                                asChild
                              >
                                <a
                                  href={`/api/contracts/documents/${doc.id}/kyc/${signer.id}/selfie`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <CameraIcon className="size-3 text-primary" />
                                  Auditar Selfie
                                </a>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-6 px-2 text-[11px]"
                                asChild
                              >
                                <a
                                  href={`/api/contracts/documents/${doc.id}/kyc/${signer.id}/id_doc`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Auditar RG/CNH
                                </a>
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      ) : signer.rejectionReason ? (
                        <p className="text-[11px] text-destructive">
                          Recusado: {signer.rejectionReason}
                        </p>
                      ) : isWaiting ? (
                        <div className="flex flex-wrap gap-1.5 border-t pt-2">
                          {canManage &&
                          (signer.role === "contractor" ||
                            signer.role === "legal_representative") ? (
                            <Button
                              type="button"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => openQuickSignModal(signer)}
                            >
                              <PenLineIcon className="size-3" />
                              Assinar agora (Contratada)
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => void handleCopyLink(signer.id, signer.signingUrl)}
                          >
                            <CopyIcon className="size-3" />
                            {copiedId === signer.id ? "Copiado!" : "Copiar link"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            onClick={() => handleShareWhatsapp(signer)}
                          >
                            <MessageCircleIcon className="size-3 text-success" />
                            Cobrar WhatsApp
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            disabled={isPending}
                            onClick={() => handleRemindEmail(signer.id)}
                          >
                            <MailIcon className="size-3 text-primary" />
                            Reenviar E-mail
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-1.5 text-xs"
                            asChild
                          >
                            <a href={signer.signingUrl} target="_blank" rel="noopener noreferrer">
                              <ExternalLinkIcon className="size-3" />
                            </a>
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}

              {canManage && isDraft ? (
                <form
                  onSubmit={handleAddSigner}
                  className="space-y-2.5 rounded-lg border bg-muted/20 p-3"
                >
                  <p className="text-xs font-semibold text-navy">Adicionar signatário</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      placeholder="Nome completo *"
                      className="h-8 text-xs"
                      required
                    />
                    <Input
                      type="email"
                      value={signerEmail}
                      onChange={(e) => setSignerEmail(e.target.value)}
                      placeholder="E-mail (para OTP) *"
                      className="h-8 text-xs"
                      required
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={signerPhone}
                      onChange={(e) => setSignerPhone(e.target.value)}
                      placeholder="WhatsApp (opcional)"
                      className="h-8 text-xs"
                    />
                    <Input
                      value={signerCpf}
                      onChange={(e) => setSignerCpf(e.target.value)}
                      placeholder="CPF (opcional)"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Select
                      value={signerRole}
                      onValueChange={(v) => setSignerRole(v as ContractSignerRole)}
                    >
                      <SelectTrigger className="h-8 text-xs sm:col-span-2">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(CONTRACT_SIGNER_ROLE_LABELS).map(([k, label]) => (
                          <SelectItem key={k} value={k}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={signerOrder}
                      onChange={(e) => setSignerOrder(e.target.value)}
                      placeholder="Ordem"
                      className="h-8 text-xs"
                      title="Ordem de assinatura"
                    />
                  </div>
                  <Select
                    value={signerAuthMethod}
                    onValueChange={(v) =>
                      setSignerAuthMethod(v as "email_otp" | "email_otp_selfie")
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="email_otp">
                        Autenticação: E-mail + Código OTP (Padrão)
                      </SelectItem>
                      <SelectItem value="email_otp_selfie">
                        Reforçada KYC: E-mail + OTP + Selfie e RG/CNH
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="submit" size="sm" variant="outline" className="w-full" disabled={isPending}>
                    <PlusIcon className="size-3.5" />
                    Incluir signatário
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>

          {/* Trilha de Auditoria Imutável */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-1.5 text-sm text-navy">
                  <ClockIcon className="size-4 text-primary" />
                  Trilha de Auditoria ({events.length})
                </CardTitle>
                <span
                  className={
                    chainValid
                      ? "inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success"
                      : "inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive"
                  }
                >
                  <ShieldCheckIcon className="size-3" />
                  {chainValid ? "Hash Chain Íntegra" : "Alerta de Cadeia"}
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-1">
                {events.map((evt) => (
                  <div key={evt.id} className="border-l-2 border-primary/30 pl-2.5 text-xs">
                    <p className="font-medium text-foreground">{evt.summary}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {fmtDateTime(evt.occurredAt)}
                      {evt.ipAddress ? ` · IP ${evt.ipAddress}` : ""}
                    </p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground/70">
                      #{evt.eventHash.slice(0, 20)}...
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Modal de Contra-assinatura rápida (Contratada 1-clique) */}
      <Dialog
        open={Boolean(quickSignTarget)}
        onOpenChange={(open) => {
          if (!open) setQuickSignTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-navy">Assinar como Contratada (1 clique)</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleQuickSignSubmit} className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Como você está autenticado no Fácila ERP, sua assinatura como representante da{" "}
              <strong className="text-foreground">{companyName}</strong> será registrada diretamente
              na trilha de auditoria (MP 2.200-2/2001 e Art. 784 § 4º CPC).
            </p>
            <div className="space-y-1">
              <Label htmlFor="qs-name" className="text-xs">
                Nome completo do representante *
              </Label>
              <Input
                id="qs-name"
                value={quickSignName}
                onChange={(e) => setQuickSignName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qs-cpf" className="text-xs">
                CPF do representante *
              </Label>
              <Input
                id="qs-cpf"
                value={quickSignCpf}
                onChange={(e) => setQuickSignCpf(e.target.value)}
                placeholder="000.000.000-00"
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setQuickSignTarget(null)}
              >
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={isPending}>
                <ShieldCheckIcon className="size-4" />
                {isPending ? "Assinando..." : "Confirmar assinatura"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
