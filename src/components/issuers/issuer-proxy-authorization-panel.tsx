"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCnpjDisplay, type CertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { formatDate } from "@/lib/format-currency";
import {
  buildMeiProxyWhatsappInstructions,
  ISSUER_PROXY_STATUS_LABELS,
  type IssuerCertificateMode,
  type IssuerProxyStatus,
} from "@/lib/issuer-proxy";
import type {
  DelegatedIssuerSummary,
  ProxyEligibleIssuerOption,
} from "@/server/dal/issuers";
import type { VerifyIssuerProxyResult } from "@/server/nfse/verify-issuer-proxy";

type IssuerProxyAuthorizationPanelProps = {
  issuer: {
    id: string;
    legalName: string;
    tradeName: string | null;
    cnpj: string;
    taxRegime: "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
    certificateMode: IssuerCertificateMode;
    proxyIssuerId: string | null;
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
    certificateUploadedAt: string | null;
    certificateExpiresAt: string | null;
    certificateExpiryStatus: CertificateExpiryStatus | null;
    certificateSubjectCn: string | null;
  };
  defaultExpirationDateInput: string;
  canManageCredentials: boolean;
  proxyEligibleIssuers: ProxyEligibleIssuerOption[];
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

export function IssuerProxyAuthorizationPanel({
  issuer,
  defaultExpirationDateInput,
  canManageCredentials,
  proxyEligibleIssuers,
  delegatedIssuers,
}: IssuerProxyAuthorizationPanelProps) {
  const router = useRouter();
  const [selectedMode, setSelectedMode] = useState<IssuerCertificateMode>(issuer.certificateMode);
  const [selectedProxyId, setSelectedProxyId] = useState<string>(
    issuer.proxyIssuerId ?? proxyEligibleIssuers[0]?.id ?? "",
  );
  const [expiresAtInput, setExpiresAtInput] = useState<string>(() =>
    toDateInput(issuer.proxyAuthorizationExpiresAt, defaultExpirationDateInput),
  );
  const [protocol, setProtocol] = useState<string>(issuer.proxyAuthorizationProtocol ?? "");
  const [notes, setNotes] = useState<string>(issuer.proxyAuthorizationNotes ?? "");
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<VerifyIssuerProxyResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [testing, startTestTransition] = useTransition();

  const selectedProxy = proxyEligibleIssuers.find((item) => item.id === selectedProxyId) ?? null;
  const hasDependents = delegatedIssuers.length > 0;
  const isDelegatedSaved = issuer.certificateMode === "delegated_issuer";

  function saveProxyUpdate(payload: {
    certificateMode: IssuerCertificateMode;
    proxyIssuerId: string | null;
    proxyAuthorizationStatus?: IssuerProxyStatus | null;
    proxyAuthorizationExpiresAt?: string | null;
    proxyAuthorizationProtocol?: string | null;
    proxyAuthorizationNotes?: string | null;
  }, successText: string) {
    setFeedback(null);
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

  function handleModeSwitch(nextMode: IssuerCertificateMode) {
    setSelectedMode(nextMode);
    setFeedback(null);
    setDiagnostic(null);

    if (nextMode === "own_a1" && issuer.certificateMode !== "own_a1") {
      saveProxyUpdate(
        {
          certificateMode: "own_a1",
          proxyIssuerId: null,
        },
        "Modo alterado para Certificado digital A1 próprio.",
      );
      return;
    }

    if (nextMode === "delegated_issuer" && selectedProxyId && issuer.certificateMode !== "delegated_issuer") {
      saveProxyUpdate(
        {
          certificateMode: "delegated_issuer",
          proxyIssuerId: selectedProxyId,
          proxyAuthorizationStatus: "pending_grant",
        },
        "Modo alterado para Procuração Eletrônica RFB. Siga o passo a passo abaixo para ativar.",
      );
    }
  }

  function handleProxyChange(nextProxyId: string) {
    setSelectedProxyId(nextProxyId);
    if (selectedMode === "delegated_issuer") {
      saveProxyUpdate(
        {
          certificateMode: "delegated_issuer",
          proxyIssuerId: nextProxyId,
          proxyAuthorizationStatus: "pending_grant",
        },
        "Emissor procurador atualizado. Confirme a procuração na Receita Federal para este CNPJ.",
      );
    }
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
    startTestTransition(async () => {
      const result = await verifyIssuerProxyReadinessAction(issuer.id);
      setDiagnostic(result);
    });
  }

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
              usando o certificado A1 de outro emissor da empresa (ideal para MEIs).
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => handleModeSwitch("own_a1")}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                selectedMode === "own_a1"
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
              disabled={pending || hasDependents}
              onClick={() => handleModeSwitch("delegated_issuer")}
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                selectedMode === "delegated_issuer"
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "hover:bg-muted/40"
              }`}
            >
              <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">Procuração Eletrônica RFB (sem certificado)</p>
                <p className="text-xs text-muted-foreground">
                  Emite usando o certificado A1 de um emissor procurador da empresa (ex.: salão
                  parceiro ou matriz).
                </p>
              </div>
            </button>
          </div>

          {hasDependents ? (
            <p className="text-xs text-muted-foreground">
              Este emissor atua como procurador de {delegatedIssuers.length} emissor(es). Para
              alterar o modo, desvincule primeiro os emissores delegados abaixo.
            </p>
          ) : null}
        </div>
      ) : null}

      {selectedMode === "own_a1" ? (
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
                Emissão sem certificado próprio do MEI: o certificado A1 do emissor procurador
                assina e transmite as notas em nome de{" "}
                <span className="font-medium text-foreground">
                  {issuer.tradeName || issuer.legalName}
                </span>
                .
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
            <Label htmlFor="proxy-issuer-select">Emissor Procurador (dono do certificado A1)</Label>
            {proxyEligibleIssuers.length === 0 ? (
              <p className="text-sm text-destructive">
                Nenhum emissor ativo com certificado A1 configurado foi encontrado nesta empresa.
                Configure primeiro o certificado A1 no emissor principal (ex.: Salão Escovato).
              </p>
            ) : (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Select
                  value={selectedProxyId}
                  onValueChange={handleProxyChange}
                  disabled={!canManageCredentials || pending}
                >
                  <SelectTrigger id="proxy-issuer-select" className="sm:max-w-md">
                    <SelectValue placeholder="Selecione o emissor procurador" />
                  </SelectTrigger>
                  <SelectContent>
                    {proxyEligibleIssuers.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.tradeName || option.legalName} · {formatCnpjDisplay(option.cnpj)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedProxy?.certificateExpiresAt ? (
                  <span className="text-xs text-muted-foreground">
                    Certificado A1 do procurador válido até{" "}
                    <strong>{formatDate(new Date(selectedProxy.certificateExpiresAt))}</strong>
                  </span>
                ) : null}
              </div>
            )}
          </div>

          {selectedProxy ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {/* Etapa 1: Outorga pelo MEI */}
              <div className="space-y-3 rounded-md border p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold">
                    Etapa 1 — Outorga pelo MEI (via gov.br)
                  </h4>
                  {issuer.proxyAuthorizationGrantedAt ? (
                    <span className="text-xs text-emerald-700 dark:text-emerald-400">
                      Registrada em {formatDate(new Date(issuer.proxyAuthorizationGrantedAt))}
                    </span>
                  ) : null}
                </div>

                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-muted-foreground">
                  <li>
                    O titular do MEI acessa{" "}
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
                    <strong>CNPJ do MEI ({formatCnpjDisplay(issuer.cnpj)})</strong>.
                  </li>
                  <li>
                    Ir em <strong>Controle de Acesso → Minhas Autorizações de Acesso → Concedidas → + Nova Autorização</strong>.
                  </li>
                  <li>
                    Informar o CNPJ do procurador{" "}
                    <strong className="font-mono text-foreground">
                      {formatCnpjDisplay(selectedProxy.cnpj)}
                    </strong>{" "}
                    ({selectedProxy.tradeName || selectedProxy.legalName}) e marcar{" "}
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
                        selectedProxy.cnpj.replace(/\D/g, ""),
                        "CNPJ do procurador copiado!",
                      )
                    }
                  >
                    <CopyIcon className="mr-1.5 size-3.5" />
                    Copiar CNPJ do procurador
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleCopyText(
                        buildMeiProxyWhatsappInstructions({
                          meiLegalName: issuer.tradeName || issuer.legalName,
                          meiCnpj: issuer.cnpj,
                          proxyLegalName: selectedProxy.tradeName || selectedProxy.legalName,
                          proxyCnpj: selectedProxy.cnpj,
                        }),
                        "Instruções prontas copiadas! Cole no WhatsApp do profissional.",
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
                            proxyIssuerId: selectedProxy.id,
                            proxyAuthorizationStatus: "pending_acceptance",
                            proxyAuthorizationExpiresAt: expiresAtInput || null,
                            proxyAuthorizationProtocol: protocol || null,
                            proxyAuthorizationNotes: notes || null,
                          },
                          "Status atualizado para Aguardando aceite do procurador.",
                        )
                      }
                    >
                      Marcar que o MEI já outorgou (aguarda aceite)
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
                  O responsável por{" "}
                  <strong className="text-foreground">
                    {selectedProxy.tradeName || selectedProxy.legalName}
                  </strong>{" "}
                  deve acessar{" "}
                  <a
                    href="https://servicos.receitafederal.gov.br"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline"
                  >
                    servicos.receitafederal.gov.br
                  </a>{" "}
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
                    placeholder="Ex.: Contrato Salão-Parceiro #12"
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
                            proxyIssuerId: selectedProxy.id,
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
                              proxyIssuerId: selectedProxy.id,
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
          {isDelegatedSaved ? (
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
          ) : null}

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
    </div>
  );
}
