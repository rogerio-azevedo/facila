"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CopyIcon,
  ExternalLinkIcon,
  FileKey2Icon,
  MessageSquareIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  UsersIcon,
  XCircleIcon,
} from "lucide-react";

import {
  updateIssuerProxyConfigAction,
  verifyIssuerProxyReadinessAction,
} from "@/actions/issuers";
import { IssuerCertificateField } from "@/components/issuers/issuer-certificate-field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import {
  formatCnpjDisplay,
  formatProxyDocumentDisplay,
  type CertificateExpiryStatus,
} from "@/lib/certificate-cnpj";
import { formatDate } from "@/lib/format-currency";
import {
  buildMeiProxyWhatsappInstructions,
  decodeProxyTargetValue,
  encodeProxyTargetValue,
  getLinkedProxyCertificateUnavailabilityReason,
  getLinkedProxyUnavailabilityReason,
  ISSUER_PROXY_STATUS_LABELS,
  type IssuerCertificateMode,
  type IssuerProxyStatus,
  type ProxyHolderType,
  type ProxyTargetOption,
} from "@/lib/issuer-proxy";
import type { DelegatedIssuerSummary } from "@/server/dal/issuers";
import type { VerifyIssuerProxyResult } from "@/server/nfse/verify-issuer-proxy";

export type LinkedProxyIssuerPanelSummary = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  status: "active" | "inactive";
  certificateMode: IssuerCertificateMode;
  hasCertificate: boolean;
  certificateExpiresAt: string | null;
  certificateExpiryStatus: CertificateExpiryStatus | null;
};

export type LinkedProxyCertificatePanelSummary = {
  id: string;
  label: string;
  holderType: ProxyHolderType;
  holderDocument: string;
  status: "active" | "inactive";
  certificateExpiresAt: string;
  certificateExpiryStatus: CertificateExpiryStatus | null;
};

type PendingModeChange =
  | { kind: "to_own_a1" }
  | { kind: "to_delegated"; targetValue: string }
  | { kind: "change_proxy"; targetValue: string };

type IssuerProxyAuthorizationPanelProps = {
  issuer: {
    id: string;
    legalName: string;
    tradeName: string | null;
    cnpj: string;
    taxRegime: "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
    certificateMode: IssuerCertificateMode;
    proxyIssuerId: string | null;
    proxyCertificateId: string | null;
    proxyAuthorizationStatus: IssuerProxyStatus | null;
    effectiveProxyStatus: IssuerProxyStatus;
    proxyExpiringSoon: boolean;
    proxyAuthorizationGrantedAt: string | null;
    proxyAuthorizationAcceptedAt: string | null;
    proxyAuthorizationExpiresAt: string | null;
    proxyAuthorizationVerifiedAt: string | null;
    proxyAuthorizationProtocol: string | null;
    proxyAuthorizationNotes: string | null;
    certificateFileName: string | null;
    hasOwnCertificate: boolean;
    certificateUploadedAt: string | null;
    certificateExpiresAt: string | null;
    certificateExpiryStatus: CertificateExpiryStatus | null;
    certificateSubjectCn: string | null;
  };
  defaultExpirationDateInput: string;
  canManageCredentials: boolean;
  proxyTargets: ProxyTargetOption[];
  linkedProxyIssuer: LinkedProxyIssuerPanelSummary | null;
  linkedProxyCertificate: LinkedProxyCertificatePanelSummary | null;
  delegatedIssuers: DelegatedIssuerSummary[];
};

const STATUS_BADGE_STYLES: Record<IssuerProxyStatus, string> = {
  pending_grant: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
  pending_acceptance: "bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-300",
  active: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300",
  expired: "bg-destructive/15 text-destructive",
  revoked: "bg-muted text-muted-foreground",
};

function toDateInput(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  return iso.slice(0, 10);
}

function buildTargetPayloadIds(targetValue: string): {
  proxyIssuerId: string | null;
  proxyCertificateId: string | null;
} {
  const decoded = decodeProxyTargetValue(targetValue);
  if (!decoded) {
    return { proxyIssuerId: null, proxyCertificateId: null };
  }
  return decoded.kind === "issuer"
    ? { proxyIssuerId: decoded.id, proxyCertificateId: null }
    : { proxyIssuerId: null, proxyCertificateId: decoded.id };
}

export function IssuerProxyAuthorizationPanel({
  issuer,
  defaultExpirationDateInput,
  canManageCredentials,
  proxyTargets,
  linkedProxyIssuer,
  linkedProxyCertificate,
  delegatedIssuers,
}: IssuerProxyAuthorizationPanelProps) {
  const router = useRouter();
  const [expiresAtInput, setExpiresAtInput] = useState<string>(() =>
    toDateInput(issuer.proxyAuthorizationExpiresAt, defaultExpirationDateInput),
  );
  const [protocol, setProtocol] = useState<string>(issuer.proxyAuthorizationProtocol ?? "");
  const [notes, setNotes] = useState<string>(issuer.proxyAuthorizationNotes ?? "");
  const [pendingChange, setPendingChange] = useState<PendingModeChange | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<VerifyIssuerProxyResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [testing, startTestTransition] = useTransition();

  const isDelegatedSaved = issuer.certificateMode === "delegated_issuer";
  const hasDependents = delegatedIssuers.length > 0;
  const currentTargetValue = issuer.proxyIssuerId
    ? encodeProxyTargetValue("issuer", issuer.proxyIssuerId)
    : issuer.proxyCertificateId
      ? encodeProxyTargetValue("certificate", issuer.proxyCertificateId)
      : "";
  const selectedProxy = proxyTargets.find((item) => item.value === currentTargetValue) ?? null;

  const linkedProxyIssuerReason = linkedProxyIssuer
    ? getLinkedProxyUnavailabilityReason(linkedProxyIssuer)
    : null;
  const linkedProxyCertReason = linkedProxyCertificate
    ? getLinkedProxyCertificateUnavailabilityReason(linkedProxyCertificate)
    : null;
  const showLinkedIssuerWarning = Boolean(isDelegatedSaved && linkedProxyIssuer && !selectedProxy);
  const showLinkedCertWarning = Boolean(
    isDelegatedSaved && linkedProxyCertificate && !selectedProxy,
  );
  const showAnyLinkedWarning = showLinkedIssuerWarning || showLinkedCertWarning;

  const hasSavedProxyDetails =
    issuer.proxyAuthorizationStatus !== "pending_grant" ||
    Boolean(
      issuer.proxyAuthorizationGrantedAt ||
        issuer.proxyAuthorizationAcceptedAt ||
        issuer.proxyAuthorizationExpiresAt ||
        issuer.proxyAuthorizationProtocol ||
        issuer.proxyAuthorizationNotes,
    );
  const issuerDisplayName = issuer.tradeName || issuer.legalName;
  const isMei = issuer.taxRegime === "mei";
  const pendingTargetProxy =
    pendingChange && pendingChange.kind !== "to_own_a1"
      ? (proxyTargets.find((item) => item.value === pendingChange.targetValue) ?? null)
      : null;

  function saveProxyUpdate(
    payload: {
      certificateMode: IssuerCertificateMode;
      proxyIssuerId: string | null;
      proxyCertificateId: string | null;
      proxyAuthorizationStatus?: IssuerProxyStatus | null;
      proxyAuthorizationExpiresAt?: string | null;
      proxyAuthorizationProtocol?: string | null;
      proxyAuthorizationNotes?: string | null;
    },
    successText: string,
  ) {
    setFeedback(null);
    setCopyFeedback(null);
    setDiagnostic(null);

    startTransition(async () => {
      const result = await updateIssuerProxyConfigAction(issuer.id, payload);
      if (!result.success) {
        setFeedback({
          tone: "error",
          text: result.message ?? "Não foi possível salvar a configuração.",
        });
        return;
      }

      setFeedback({ tone: "success", text: successText });
      router.refresh();
    });
  }

  function handleRequestModeSwitch(nextMode: IssuerCertificateMode) {
    setFeedback(null);
    setCopyFeedback(null);
    setDialogError(null);

    if (nextMode === "own_a1") {
      if (!isDelegatedSaved) return;
      setPendingChange({ kind: "to_own_a1" });
      return;
    }

    if (nextMode === "delegated_issuer") {
      if (isDelegatedSaved || hasDependents || proxyTargets.length === 0) return;
      setPendingChange({
        kind: "to_delegated",
        targetValue: proxyTargets[0]!.value,
      });
    }
  }

  function handleRequestProxyChange(nextTargetValue: string) {
    if (!nextTargetValue || nextTargetValue === currentTargetValue) {
      return;
    }
    setFeedback(null);
    setCopyFeedback(null);
    setDialogError(null);
    setPendingChange({ kind: "change_proxy", targetValue: nextTargetValue });
  }

  function handleDialogOpenChange(open: boolean) {
    if (!open && !pending) {
      setPendingChange(null);
      setDialogError(null);
    }
  }

  function handleConfirmPendingChange() {
    if (!pendingChange) return;

    setDialogError(null);
    setFeedback(null);
    setCopyFeedback(null);
    setDiagnostic(null);

    if (pendingChange.kind === "to_own_a1") {
      startTransition(async () => {
        const result = await updateIssuerProxyConfigAction(issuer.id, {
          certificateMode: "own_a1",
          proxyIssuerId: null,
          proxyCertificateId: null,
        });
        if (!result.success) {
          setDialogError(result.message ?? "Não foi possível alterar o modo de assinatura.");
          return;
        }

        setExpiresAtInput(defaultExpirationDateInput);
        setProtocol("");
        setNotes("");
        setPendingChange(null);
        setFeedback({
          tone: "success",
          text: "Modo alterado para Certificado digital A1 próprio.",
        });
        router.refresh();
      });
      return;
    }

    const ids = buildTargetPayloadIds(pendingChange.targetValue);
    if (!ids.proxyIssuerId && !ids.proxyCertificateId) {
      setDialogError("Selecione o procurador (dono do certificado A1).");
      return;
    }

    const isSwitchingMode = pendingChange.kind === "to_delegated";

    startTransition(async () => {
      const result = await updateIssuerProxyConfigAction(issuer.id, {
        certificateMode: "delegated_issuer",
        proxyIssuerId: ids.proxyIssuerId,
        proxyCertificateId: ids.proxyCertificateId,
        proxyAuthorizationStatus: "pending_grant",
      });
      if (!result.success) {
        setDialogError(
          result.message ??
            (isSwitchingMode
              ? "Não foi possível alterar o modo de assinatura."
              : "Não foi possível atualizar o procurador."),
        );
        return;
      }

      setExpiresAtInput(defaultExpirationDateInput);
      if (isSwitchingMode) {
        setProtocol("");
        setNotes("");
      }
      setPendingChange(null);
      setFeedback({
        tone: "success",
        text: isSwitchingMode
          ? "Modo alterado para Procuração Eletrônica RFB. Siga o passo a passo abaixo para ativar."
          : "Procurador atualizado. Confirme a procuração na Receita Federal para este CNPJ.",
      });
      router.refresh();
    });
  }

  async function handleCopyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback(label);
    } catch {
      setFeedback({ tone: "error", text: "Não foi possível copiar para a área de transferência." });
    }
  }

  function handleRunDiagnostic() {
    setFeedback(null);
    setCopyFeedback(null);
    startTestTransition(async () => {
      const result = await verifyIssuerProxyReadinessAction(issuer.id);
      setDiagnostic(result);
    });
  }

  const delegatedCardDisabled =
    pending || hasDependents || (!isDelegatedSaved && proxyTargets.length === 0);

  const delegatedCardSubtitle = hasDependents
    ? "Indisponível enquanto este emissor atuar como procurador de outros emissores."
    : !isDelegatedSaved && proxyTargets.length === 0
      ? issuer.hasOwnCertificate
        ? "Disponível quando houver outro emissor A1 ou procurador (e-CPF / e-CNPJ) cadastrado."
        : "Cadastre um certificado A1 em outro emissor ou em Procuradores (e-CPF / e-CNPJ) para habilitar."
      : "Emite usando o certificado A1 de outro emissor da empresa ou de um procurador (e-CPF / e-CNPJ).";

  const selectedProxyPayloadIds = selectedProxy
    ? buildTargetPayloadIds(selectedProxy.value)
    : { proxyIssuerId: null, proxyCertificateId: null };

  return (
    <div className="space-y-4">
      {canManageCredentials ? (
        <div className="space-y-3 rounded-lg border bg-card p-4">
          <div>
            <h3 className="text-base font-semibold">Modo de assinatura digital (NFS-e)</h3>
            <p className="text-sm text-muted-foreground">
              Escolha se este emissor usa um certificado A1 próprio ou emite via{" "}
              <span className="font-medium text-foreground">
                Procuração Eletrônica da Receita Federal (serviço 00233)
              </span>{" "}
              usando o certificado A1 de outro emissor da empresa ou de um procurador cadastrado
              (e-CPF / e-CNPJ).
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => handleRequestModeSwitch("own_a1")}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                !isDelegatedSaved
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "hover:bg-muted/40"
              }`}
            >
              <FileKey2Icon className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Certificado A1 próprio</p>
                <p className="text-xs text-muted-foreground">
                  Upload do arquivo .pfx/.p12 emitido para o CNPJ deste emissor.
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={delegatedCardDisabled}
              onClick={() => handleRequestModeSwitch("delegated_issuer")}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isDelegatedSaved
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "hover:bg-muted/40"
              }`}
            >
              <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Procuração Eletrônica RFB (sem certificado)</p>
                <p className="text-xs text-muted-foreground">{delegatedCardSubtitle}</p>
              </div>
            </button>
          </div>

          {hasDependents ? (
            <p className="text-xs text-muted-foreground">
              Este emissor atua como procurador de {delegatedIssuers.length} emissor(es). Para
              alterar o modo, desvincule primeiro os emissores delegados abaixo.
            </p>
          ) : !isDelegatedSaved && proxyTargets.length === 0 ? (
            issuer.hasOwnCertificate ? (
              <p className="text-xs text-muted-foreground">
                Este emissor já possui certificado A1 próprio e não pode ser procurador de si mesmo.
                Para emitir NFS-e de outro CNPJ usando este certificado, cadastre o outro emissor em{" "}
                <Link href="/issuers/new" className="font-medium text-primary underline">
                  Novo emissor
                </Link>
                . Se quiser emitir usando o e-CPF de um contador, cadastre-o em{" "}
                <Link href="/issuers#procuradores" className="font-medium text-primary underline">
                  Procuradores (A1)
                </Link>
                .
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Nenhum outro emissor ativo ou certificado de procurador (e-CPF / e-CNPJ) foi
                encontrado nesta empresa. Importe o certificado A1 deste emissor abaixo ou cadastre
                um procurador em{" "}
                <Link href="/issuers#procuradores" className="font-medium text-primary underline">
                  Emissores → Procuradores (A1)
                </Link>
                .
              </p>
            )
          ) : null}

          {!isDelegatedSaved && feedback ? (
            <p
              className={`text-sm ${
                feedback.tone === "success"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-destructive"
              }`}
            >
              {feedback.text}
            </p>
          ) : null}
        </div>
      ) : null}

      {!isDelegatedSaved ? (
        <>
          <IssuerCertificateField
            issuerId={issuer.id}
            fileName={issuer.certificateFileName}
            uploadedAt={issuer.certificateUploadedAt}
            expiresAt={issuer.certificateExpiresAt}
            expiryStatus={issuer.certificateExpiryStatus}
            subjectCn={issuer.certificateSubjectCn}
            canManageCredentials={canManageCredentials}
          />

          {delegatedIssuers.length > 0 ? (
            <div className="space-y-3 rounded-lg border bg-card p-4">
              <div className="flex items-center gap-2">
                <UsersIcon className="size-4 text-primary" />
                <h4 className="text-sm font-semibold">
                  Emissores delegados usando este certificado A1 ({delegatedIssuers.length})
                </h4>
              </div>
              <p className="text-xs text-muted-foreground">
                Renovar ou remover o certificado A1 acima impacta automaticamente todos os emissores
                abaixo.
              </p>
              <div className="divide-y rounded-md border">
                {delegatedIssuers.map((dep) => {
                  const status = dep.proxyAuthorizationStatus ?? "pending_grant";
                  return (
                    <div
                      key={dep.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <div>
                        <Link
                          href={`/issuers/${dep.id}`}
                          className="font-medium hover:underline"
                        >
                          {dep.tradeName || dep.legalName}
                        </Link>
                        <p className="text-xs text-muted-foreground">
                          {formatCnpjDisplay(dep.cnpj)} · {dep.taxRegime.toUpperCase()}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[status]}`}
                      >
                        {ISSUER_PROXY_STATUS_LABELS[status]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="space-y-4 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">
                Procuração Eletrônica RFB — Serviço 00233 (NFS-e)
              </h3>
              <p className="text-sm text-muted-foreground">
                {isMei
                  ? "Emissão sem certificado próprio do MEI:"
                  : "Emissão sem certificado próprio:"}{" "}
                o certificado A1 do procurador assina e transmite as notas em nome de{" "}
                <span className="font-medium text-foreground">{issuerDisplayName}</span>.
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_BADGE_STYLES[issuer.effectiveProxyStatus]}`}
            >
              {ISSUER_PROXY_STATUS_LABELS[issuer.effectiveProxyStatus]}
            </span>
          </div>

          {/* Seleção do Procurador */}
          <div className="space-y-2 rounded-md border bg-muted/20 p-3">
            <Label htmlFor="proxy-target-select">Procurador (dono do certificado A1)</Label>

            {showLinkedIssuerWarning && linkedProxyIssuer ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                <p>
                  O emissor procurador vinculado (
                  <Link
                    href={`/issuers/${linkedProxyIssuer.id}`}
                    className="font-semibold underline"
                  >
                    {linkedProxyIssuer.tradeName || linkedProxyIssuer.legalName} ·{" "}
                    {formatCnpjDisplay(linkedProxyIssuer.cnpj)}
                  </Link>
                  ) {linkedProxyIssuerReason ?? "não está elegível para assinatura"}. Regularize o
                  cadastro do procurador
                  {proxyTargets.length > 0 ? " ou selecione outro procurador abaixo" : ""}.
                </p>
              </div>
            ) : null}

            {showLinkedCertWarning && linkedProxyCertificate ? (
              <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                <p>
                  O certificado procurador vinculado (
                  <Link href="/issuers#procuradores" className="font-semibold underline">
                    {linkedProxyCertificate.label} (
                    {linkedProxyCertificate.holderType === "cpf" ? "e-CPF" : "e-CNPJ"}) ·{" "}
                    {formatProxyDocumentDisplay(
                      linkedProxyCertificate.holderType,
                      linkedProxyCertificate.holderDocument,
                    )}
                  </Link>
                  ) {linkedProxyCertReason ?? "não está elegível para assinatura"}. Regularize em{" "}
                  <Link href="/issuers#procuradores" className="underline">
                    Procuradores (A1)
                  </Link>
                  {proxyTargets.length > 0 ? " ou selecione outro procurador abaixo" : ""}.
                </p>
              </div>
            ) : null}

            {proxyTargets.length === 0 ? (
              !showAnyLinkedWarning ? (
                <p className="text-sm text-destructive">
                  Nenhum outro emissor ativo ou certificado de procurador (e-CPF / e-CNPJ) foi
                  encontrado nesta empresa. Cadastre um procurador em{" "}
                  <Link href="/issuers#procuradores" className="underline">
                    Emissores → Procuradores (A1)
                  </Link>
                  .
                </p>
              ) : null
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={selectedProxy?.value ?? ""}
                  onValueChange={handleRequestProxyChange}
                  disabled={!canManageCredentials || pending}
                >
                  <SelectTrigger id="proxy-target-select" className="sm:max-w-lg">
                    <SelectValue
                      placeholder={
                        showAnyLinkedWarning
                          ? "Selecione outro procurador"
                          : "Selecione o procurador"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {proxyTargets.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label} ({option.holderType === "cpf" ? "e-CPF" : "e-CNPJ"}) ·{" "}
                        {formatProxyDocumentDisplay(option.holderType, option.document)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedProxy?.certificateExpiresAt ? (
                  selectedProxy.certificateExpiryStatus === "expired" ? (
                    <span className="text-xs font-medium text-destructive">
                      Certificado A1 do procurador expirado em{" "}
                      <strong>{formatDate(new Date(selectedProxy.certificateExpiresAt))}</strong>.{" "}
                      <Link
                        href={
                          selectedProxy.kind === "issuer"
                            ? `/issuers/${selectedProxy.id}`
                            : "/issuers#procuradores"
                        }
                        className="underline"
                      >
                        Renovar certificado
                      </Link>
                    </span>
                  ) : selectedProxy.certificateExpiryStatus === "expiring_soon" ? (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      Certificado A1 do procurador expira em{" "}
                      <strong>{formatDate(new Date(selectedProxy.certificateExpiresAt))}</strong>
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      Certificado A1 do procurador válido até{" "}
                      <strong>{formatDate(new Date(selectedProxy.certificateExpiresAt))}</strong>
                    </span>
                  )
                ) : null}
              </div>
            )}
          </div>

          {selectedProxy ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Etapa 1: Outorga pelo contribuinte */}
              <div className="space-y-3 rounded-md border p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">
                    {isMei
                      ? "Etapa 1 — Outorga pelo MEI (via gov.br)"
                      : "Etapa 1 — Outorga pela empresa (via gov.br)"}
                  </h4>
                  {issuer.proxyAuthorizationGrantedAt ? (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400">
                      Registrada em {formatDate(new Date(issuer.proxyAuthorizationGrantedAt))}
                    </span>
                  ) : null}
                </div>

                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
                  <li>
                    {isMei ? "O titular do MEI acessa " : "O responsável legal da empresa acessa "}
                    <a
                      href="https://servicos.receitafederal.gov.br"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 font-medium text-primary underline"
                    >
                      servicos.receitafederal.gov.br
                      <ExternalLinkIcon className="size-3" />
                    </a>{" "}
                    com sua conta <strong>gov.br (Prata ou Ouro)</strong>.
                  </li>
                  <li className="text-foreground">
                    <strong>Importante:</strong> no topo da tela, alternar o perfil do CPF para o{" "}
                    <strong>
                      {isMei ? "CNPJ do MEI" : "CNPJ da empresa"} ({formatCnpjDisplay(issuer.cnpj)})
                    </strong>
                    .
                  </li>
                  <li>
                    Ir em{" "}
                    <strong>
                      Controle de Acesso → Minhas Autorizações de Acesso → Concedidas → + Nova
                      Autorização
                    </strong>
                    .
                  </li>
                  <li>
                    Informar o{" "}
                    {selectedProxy.holderType === "cpf"
                      ? "CPF do procurador "
                      : "CNPJ do procurador "}
                    <strong className="font-mono text-foreground">
                      {formatProxyDocumentDisplay(selectedProxy.holderType, selectedProxy.document)}
                    </strong>{" "}
                    ({selectedProxy.label}) e marcar{" "}
                    <strong>apenas o serviço 00233 - NFS-e</strong>.
                  </li>
                  <li>Assinar pelo app gov.br.</li>
                </ol>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleCopyText(
                        selectedProxy.document.replace(/[^0-9A-Za-z]/g, ""),
                        selectedProxy.holderType === "cpf"
                          ? "CPF do procurador copiado!"
                          : "CNPJ do procurador copiado!",
                      )
                    }
                  >
                    <CopyIcon className="mr-1.5 size-3.5" />
                    {selectedProxy.holderType === "cpf"
                      ? "Copiar CPF do procurador"
                      : "Copiar CNPJ do procurador"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleCopyText(
                        buildMeiProxyWhatsappInstructions({
                          meiLegalName: issuerDisplayName,
                          meiCnpj: issuer.cnpj,
                          proxyLegalName: selectedProxy.label,
                          proxyCnpj: selectedProxy.document,
                          proxyHolderType: selectedProxy.holderType,
                          issuerTaxRegime: issuer.taxRegime,
                        }),
                        "Instruções prontas copiadas! Cole no WhatsApp do cliente/profissional.",
                      )
                    }
                  >
                    <MessageSquareIcon className="mr-1.5 size-3.5" />
                    Copiar instruções p/ WhatsApp
                  </Button>
                </div>

                {canManageCredentials && issuer.effectiveProxyStatus === "pending_grant" ? (
                  <div className="pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      onClick={() =>
                        saveProxyUpdate(
                          {
                            certificateMode: "delegated_issuer",
                            proxyIssuerId: selectedProxyPayloadIds.proxyIssuerId,
                            proxyCertificateId: selectedProxyPayloadIds.proxyCertificateId,
                            proxyAuthorizationStatus: "pending_acceptance",
                            proxyAuthorizationExpiresAt: expiresAtInput || null,
                            proxyAuthorizationProtocol: protocol || null,
                            proxyAuthorizationNotes: notes || null,
                          },
                          "Status atualizado para Aguardando aceite do procurador.",
                        )
                      }
                    >
                      {isMei
                        ? "Marcar que o MEI já outorgou (aguarda aceite)"
                        : "Marcar que a empresa já outorgou (aguarda aceite)"}
                    </Button>
                  </div>
                ) : null}
              </div>

              {/* Etapa 2: Aceite pelo Procurador */}
              <div className="space-y-3 rounded-md border p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">
                    Etapa 2 — Aceite pelo Procurador (até 30 dias)
                  </h4>
                  {issuer.proxyAuthorizationAcceptedAt ? (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400">
                      Aceita em {formatDate(new Date(issuer.proxyAuthorizationAcceptedAt))}
                    </span>
                  ) : null}
                </div>

                <p className="text-xs text-muted-foreground">
                  {selectedProxy.holderType === "cpf" ? (
                    <>
                      O procurador <strong className="text-foreground">{selectedProxy.label}</strong>{" "}
                      deve acessar{" "}
                    </>
                  ) : (
                    <>
                      O responsável por{" "}
                      <strong className="text-foreground">{selectedProxy.label}</strong> deve
                      acessar{" "}
                    </>
                  )}
                  <a
                    href="https://servicos.receitafederal.gov.br"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline"
                  >
                    servicos.receitafederal.gov.br
                  </a>{" "}
                  {selectedProxy.holderType === "cpf" ? "(com gov.br ou e-CPF)" : "(no perfil CNPJ)"}{" "}
                  → <strong>Minhas Autorizações de Acesso → Recebidas → Validar/Aceitar</strong>.
                  Sem esse aceite a procuração não fica ativa na Sefin.
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="proxy-expires-at">Validade da procuração *</Label>
                    <Input
                      id="proxy-expires-at"
                      type="date"
                      value={expiresAtInput}
                      onChange={(event) => setExpiresAtInput(event.target.value)}
                      disabled={!canManageCredentials || pending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="proxy-protocol">Protocolo / referência (opcional)</Label>
                    <Input
                      id="proxy-protocol"
                      value={protocol}
                      onChange={(event) => setProtocol(event.target.value)}
                      placeholder="Ex.: Autorização RFB 2026"
                      disabled={!canManageCredentials || pending}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="proxy-notes">Observações (opcional)</Label>
                  <Input
                    id="proxy-notes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Ex.: Procuração contabilidade"
                    disabled={!canManageCredentials || pending}
                  />
                </div>

                {canManageCredentials ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        saveProxyUpdate(
                          {
                            certificateMode: "delegated_issuer",
                            proxyIssuerId: selectedProxyPayloadIds.proxyIssuerId,
                            proxyCertificateId: selectedProxyPayloadIds.proxyCertificateId,
                            proxyAuthorizationStatus: "active",
                            proxyAuthorizationExpiresAt: expiresAtInput,
                            proxyAuthorizationProtocol: protocol || null,
                            proxyAuthorizationNotes: notes || null,
                          },
                          "Procuração marcada como ativa! Emissor liberado para emissão de NFS-e.",
                        )
                      }
                    >
                      <CheckCircle2Icon className="mr-1.5 size-4" />
                      {issuer.effectiveProxyStatus === "active"
                        ? "Atualizar dados da procuração"
                        : "Confirmar aceite e ativar"}
                    </Button>

                    {issuer.effectiveProxyStatus === "active" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() =>
                          saveProxyUpdate(
                            {
                              certificateMode: "delegated_issuer",
                              proxyIssuerId: selectedProxyPayloadIds.proxyIssuerId,
                              proxyCertificateId: selectedProxyPayloadIds.proxyCertificateId,
                              proxyAuthorizationStatus: "revoked",
                              proxyAuthorizationExpiresAt: expiresAtInput || null,
                              proxyAuthorizationProtocol: protocol || null,
                              proxyAuthorizationNotes: notes || null,
                            },
                            "Procuração marcada como revogada. Novas emissões foram bloqueadas.",
                          )
                        }
                      >
                        Marcar como revogada
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Etapa 3: Verificação e prontidão */}
          <div className="space-y-3 rounded-md border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Etapa 3 — Validação mTLS e prontidão</p>
                <p className="text-xs text-muted-foreground">
                  Testa o certificado A1 do procurador, handshake mTLS no Sistema Nacional e dados
                  fiscais deste emissor.
                  {issuer.proxyAuthorizationVerifiedAt
                    ? ` Última emissão/reconciliação confirmada pela Sefin em ${formatDate(new Date(issuer.proxyAuthorizationVerifiedAt))}.`
                    : ""}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={testing}
                onClick={handleRunDiagnostic}
              >
                <RefreshCwIcon className={`mr-1.5 size-3.5 ${testing ? "animate-spin" : ""}`} />
                {testing ? "Validando..." : "Validar configuração mTLS"}
              </Button>
            </div>

            {diagnostic ? (
              <div className="space-y-2 rounded-md border bg-background p-3 text-xs">
                <p
                  className={`font-medium ${
                    diagnostic.ok
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {diagnostic.message}
                </p>
                {diagnostic.checks.length > 0 ? (
                  <ul className="space-y-1.5 pt-1">
                    {diagnostic.checks.map((check) => (
                      <li key={check.label} className="flex items-start gap-2">
                        {check.ok ? (
                          <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                        ) : (
                          <XCircleIcon className="mt-0.5 size-3.5 shrink-0 text-destructive" />
                        )}
                        <div>
                          <span className="font-medium text-foreground">{check.label}:</span>{" "}
                          <span className="text-muted-foreground">{check.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>

          {issuer.proxyExpiringSoon && issuer.proxyAuthorizationExpiresAt ? (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              Atenção: esta procuração expira em{" "}
              {formatDate(new Date(issuer.proxyAuthorizationExpiresAt))}. Solicite a renovação com
              antecedência para não interromper as emissões.
            </p>
          ) : null}

          {copyFeedback ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{copyFeedback}</p>
          ) : null}
          {feedback ? (
            <p
              className={`text-sm ${
                feedback.tone === "success"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-destructive"
              }`}
            >
              {feedback.text}
            </p>
          ) : null}
        </div>
      )}

      <Dialog open={pendingChange !== null} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="max-w-md">
          {pendingChange ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {pendingChange.kind === "to_own_a1"
                    ? "Alterar para Certificado A1 próprio?"
                    : pendingChange.kind === "to_delegated"
                      ? "Alterar para Procuração Eletrônica RFB?"
                      : "Trocar procurador?"}
                </DialogTitle>
                <DialogDescription>
                  {pendingChange.kind === "to_own_a1" ? (
                    <>
                      {hasSavedProxyDetails
                        ? "Ao voltar para Certificado A1 próprio, o vínculo com o procurador e os dados registrados da procuração RFB (status, validade, protocolo e observações) serão removidos."
                        : "O emissor deixará de usar procuração eletrônica e passará a utilizar certificado digital A1 próprio."}
                      {!issuer.hasOwnCertificate
                        ? " Será necessário importar um arquivo .pfx/.p12 deste CNPJ antes de emitir novas NFS-e."
                        : ""}
                    </>
                  ) : pendingChange.kind === "to_delegated" ? (
                    issuer.hasOwnCertificate ? (
                      "Este emissor já possui certificado A1 próprio configurado. Ao alterar para Procuração Eletrônica RFB, novas emissões de NFS-e ficarão bloqueadas até a outorga e o aceite da procuração (serviço 00233) na Receita Federal. O arquivo .pfx enviado não será apagado."
                    ) : (
                      "Este emissor passará a emitir NFS-e usando o certificado A1 do procurador selecionado abaixo, após outorga e aceite da procuração (serviço 00233) na Receita Federal."
                    )
                  ) : (
                    <>
                      Ao trocar o procurador para{" "}
                      <strong>{pendingTargetProxy?.label ?? "o procurador selecionado"}</strong>, o
                      status da procuração será reiniciado para{" "}
                      <strong>{ISSUER_PROXY_STATUS_LABELS.pending_grant}</strong> e uma nova
                      autorização (serviço 00233) precisará ser outorgada e aceita na Receita
                      Federal para este CNPJ.
                    </>
                  )}
                </DialogDescription>
              </DialogHeader>

              {pendingChange.kind === "to_delegated" ? (
                <div className="space-y-2">
                  <Label htmlFor="confirm-proxy-target-select">
                    Procurador (dono do certificado A1)
                  </Label>
                  <Select
                    value={pendingChange.targetValue}
                    onValueChange={(value) =>
                      setPendingChange({ kind: "to_delegated", targetValue: value })
                    }
                    disabled={pending}
                  >
                    <SelectTrigger id="confirm-proxy-target-select" className="w-full">
                      <SelectValue placeholder="Selecione o procurador" />
                    </SelectTrigger>
                    <SelectContent>
                      {proxyTargets.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label} ({option.holderType === "cpf" ? "e-CPF" : "e-CNPJ"}) ·{" "}
                          {formatProxyDocumentDisplay(option.holderType, option.document)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {pendingTargetProxy?.certificateExpiresAt ? (
                    <p
                      className={`text-xs ${
                        pendingTargetProxy.certificateExpiryStatus === "expired"
                          ? "font-medium text-destructive"
                          : "text-muted-foreground"
                      }`}
                    >
                      {pendingTargetProxy.certificateExpiryStatus === "expired"
                        ? "Certificado A1 expirado em "
                        : "Certificado A1 válido até "}
                      <strong>
                        {formatDate(new Date(pendingTargetProxy.certificateExpiresAt))}
                      </strong>
                    </p>
                  ) : null}
                </div>
              ) : null}

              {dialogError ? <p className="text-sm text-destructive">{dialogError}</p> : null}

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => handleDialogOpenChange(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant={
                    pendingChange.kind === "to_own_a1" && hasSavedProxyDetails
                      ? "destructive"
                      : "default"
                  }
                  disabled={pending}
                  onClick={handleConfirmPendingChange}
                >
                  {pending
                    ? "Salvando…"
                    : pendingChange.kind === "change_proxy"
                      ? "Confirmar troca"
                      : "Confirmar alteração"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
