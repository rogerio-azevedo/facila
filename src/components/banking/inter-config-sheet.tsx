"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  LandmarkIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UploadIcon,
  WebhookIcon,
} from "lucide-react";

import { updateBankAccountStatementCutoffAction } from "@/actions/bank-accounts";
import { listBankWebhookEventsAction } from "@/actions/bank-webhook-events";
import {
  deleteInterWebhookAction,
  getInterWebhookStatusAction,
  registerInterWebhookAction,
  removeInterCredentialsAction,
  syncInterChargesAction,
  syncInterStatementAction,
  testInterConnectionAction,
  type InterWebhookStatusData,
} from "@/actions/inter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { bankWebhookEventStatusLabels } from "@/schemas/bank-webhook-events";
import type { BankWebhookEventDTO } from "@/server/dal/bank-webhook-events";

export type InterAccountDrawerTarget = {
  id: string;
  name: string;
  agency: string | null;
  accountNumber: string | null;
  accountDigit: string | null;
  hasInterCredentials: boolean;
  interCertFilename: string | null;
  interCredentialsUploadedAt: Date | null;
  hasInterWebhook: boolean;
  interWebhookRegisteredAt: Date | null;
  interLastSyncAt: Date | null;
  interLastBalance: number | null;
  statementSyncStartDate: string | null;
};

type InterConfigSheetProps = {
  account: InterAccountDrawerTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManageCredentials: boolean;
};

export function InterConfigSheet({
  account,
  open,
  onOpenChange,
  canManageCredentials,
}: InterConfigSheetProps) {
  const router = useRouter();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [oauthScopes, setOauthScopes] = useState(
    "boleto-cobranca.read boleto-cobranca.write extrato.read",
  );
  const [certFile, setCertFile] = useState<File | null>(null);
  const [keyFile, setKeyFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [webhookEvents, setWebhookEvents] = useState<BankWebhookEventDTO[] | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<InterWebhookStatusData | null>(null);
  const [cutoffDate, setCutoffDate] = useState(account?.statementSyncStartDate ?? "");
  const [isPending, startTransition] = useTransition();

  const accountId = account?.id ?? null;
  const hasInterCredentials = Boolean(account?.hasInterCredentials);

  useEffect(() => {
    if (!open || !accountId || !hasInterCredentials) {
      return;
    }

    let cancelled = false;
    void getInterWebhookStatusAction(accountId).then((res) => {
      if (!cancelled && res.success && res.data) {
        setWebhookStatus(res.data);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, accountId, hasInterCredentials]);

  if (!account) {
    return null;
  }

  const handleUploadCredentials = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFeedback(null);

    if (!certFile || !keyFile) {
      setFeedback({
        kind: "error",
        text: "Selecione os dois arquivos mTLS (.crt e .key) gerados no portal do Banco Inter.",
      });
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("clientId", clientId);
      formData.append("clientSecret", clientSecret);
      formData.append("oauthScopes", oauthScopes);
      formData.append("certFile", certFile);
      formData.append("keyFile", keyFile);

      const response = await fetch(`/api/bank-accounts/${account.id}/inter-credentials`, {
        method: "POST",
        body: formData,
      });

      const body = (await response.json().catch(() => null)) as {
        error?: string;
        webhookUrl?: string;
      } | null;

      if (!response.ok) {
        setFeedback({
          kind: "error",
          text: body?.error ?? "Falha ao salvar credenciais do Banco Inter.",
        });
        return;
      }

      setClientId("");
      setClientSecret("");
      setCertFile(null);
      setKeyFile(null);
      setFeedback({
        kind: "success",
        text: "Credenciais mTLS cifradas e salvas com sucesso! Agora você pode testar a conexão.",
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Erro ao enviar credenciais.",
      });
    } finally {
      setUploading(false);
    }
  };

  const runAction = (fn: () => Promise<{ success: boolean; message?: string }>) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await fn();
      setFeedback({
        kind: res.success ? "success" : "error",
        text: res.message ?? (res.success ? "Operação concluída." : "Falha na operação."),
      });
      if (res.success) {
        router.refresh();
      }
    });
  };

  const handleSaveCutoff = (nextDate: string | null) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateBankAccountStatementCutoffAction(account.id, {
        statementSyncStartDate: nextDate,
      });
      if (!res.success) {
        const msg =
          res.errors?.statementSyncStartDate?.[0] ??
          res.errors?.form?.[0] ??
          "Não foi possível salvar a data de corte.";
        setFeedback({ kind: "error", text: msg });
        return;
      }
      setCutoffDate(nextDate ?? "");
      setFeedback({
        kind: "success",
        text: res.message ?? "Data de corte do extrato salva.",
      });
      router.refresh();
    });
  };

  const handleLoadLogs = () => {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await listBankWebhookEventsAction(account.id);
        setWebhookEvents(res.events);
      } catch (error) {
        setFeedback({
          kind: "error",
          text: error instanceof Error ? error.message : "Não foi possível carregar logs.",
        });
      }
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b pb-4">
          <SheetTitle className="flex items-center gap-2">
            <LandmarkIcon className="size-5 text-primary" />
            Integração Banco Inter v3 — {account.name}
          </SheetTitle>
          <SheetDescription>
            Emissão híbrida Boleto + Pix, certificados mTLS cifrados em repouso (AES-256-GCM),
            webhook de baixa automática e sincronização de extrato.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 py-5">
          {feedback ? (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-sm ${
                feedback.kind === "success"
                  ? "border-success/30 bg-success-soft text-success"
                  : "border-destructive/30 bg-destructive/10 text-destructive"
              }`}
            >
              {feedback.text}
            </div>
          ) : null}

          <div className="grid gap-3 rounded-lg border bg-muted/30 p-3.5 text-xs sm:grid-cols-2">
            <div>
              <p className="text-muted-foreground">Status mTLS</p>
              <p className="mt-0.5 flex items-center gap-1.5 font-medium text-foreground">
                {account.hasInterCredentials ? (
                  <>
                    <CheckCircle2Icon className="size-3.5 text-success" />
                    Conectado ({account.interCertFilename ?? "cert.crt"})
                  </>
                ) : (
                  <>
                    <ShieldCheckIcon className="size-3.5 text-warning" />
                    Aguardando credenciais
                  </>
                )}
              </p>
            </div>

            <div>
              <p className="text-muted-foreground">Webhook cobrança</p>
              <p className="mt-0.5 font-medium text-foreground">
                {account.interWebhookRegisteredAt
                  ? `Registrado (${new Date(account.interWebhookRegisteredAt).toLocaleDateString("pt-BR")})`
                  : "Não registrado no Inter"}
              </p>
            </div>

            <div>
              <p className="text-muted-foreground">Último saldo Inter</p>
              <p className="mt-0.5 font-mono font-semibold text-foreground">
                {account.interLastBalance !== null
                  ? formatCurrency(account.interLastBalance)
                  : "—"}
              </p>
            </div>

            <div>
              <p className="text-muted-foreground">Última sincronização</p>
              <p className="mt-0.5 font-medium text-foreground">
                {account.interLastSyncAt
                  ? new Date(account.interLastSyncAt).toLocaleString("pt-BR")
                  : "Nunca sincronizado"}
              </p>
            </div>

            <div className="sm:col-span-2">
              <p className="text-muted-foreground">Data inicial do extrato (corte)</p>
              <p className="mt-0.5 font-mono font-medium text-foreground">
                {account.statementSyncStartDate
                  ? `A partir de ${formatDate(account.statementSyncStartDate)}`
                  : "Automática (usa data do Saldo inicial, se houver)"}
              </p>
            </div>
          </div>

          {account.hasInterCredentials ? (
            <div className="space-y-3 rounded-lg border p-4">
              <p className="text-sm font-semibold">Operações e sincronização</p>
              <div className="flex flex-wrap gap-2">
                {canManageCredentials ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => runAction(() => testInterConnectionAction(account.id))}
                  >
                    <ShieldCheckIcon className="mr-1.5 size-4" />
                    Testar OAuth2 + mTLS
                  </Button>
                ) : null}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => runAction(() => syncInterChargesAction(account.id, 7))}
                >
                  <RefreshCwIcon className="mr-1.5 size-4" />
                  Sincronizar liquidações (7d)
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => runAction(() => syncInterStatementAction(account.id, 15))}
                >
                  <RefreshCwIcon className="mr-1.5 size-4" />
                  Sincronizar extrato & saldo
                </Button>
              </div>

              <div className="space-y-1.5 border-t pt-3">
                <Label htmlFor="inter-statement-cutoff" className="text-xs">
                  Data inicial do extrato (corte)
                </Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="inter-statement-cutoff"
                    type="date"
                    value={cutoffDate}
                    onChange={(e) => setCutoffDate(e.target.value)}
                    className="h-8 w-44 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => handleSaveCutoff(cutoffDate || null)}
                  >
                    Salvar corte
                  </Button>
                  {account.statementSyncStartDate || cutoffDate ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isPending}
                      onClick={() => handleSaveCutoff(null)}
                    >
                      Limpar
                    </Button>
                  ) : null}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Evita importar movimentações anteriores ao saldo inicial ao sincronizar com o
                  Inter ou enviar OFX.
                </p>
              </div>

              {webhookStatus ? (
                <div className="space-y-1.5 rounded-md border bg-muted/30 p-3 text-xs">
                  {webhookStatus.isMismatch || webhookStatus.registeredRedirectsTo ? (
                    <>
                      <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-2.5 py-2 text-warning">
                        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <p className="font-medium">
                          {webhookStatus.registeredRedirectsTo
                            ? "A URL registrada no Banco Inter sofre redirecionamento HTTP (301/308). O Inter não segue redirecionamentos em webhooks e a baixa automática falha. Clique em \"Re-registrar webhook\" para corrigir."
                            : "O webhook registrado no Banco Inter aponta para outro endereço. Clique em \"Re-registrar webhook\" para atualizar para esta plataforma."}
                        </p>
                      </div>
                      {webhookStatus.registeredWebhookUrl ? (
                        <p className="font-mono text-[11px] break-all text-warning">
                          Registrada no Inter: {webhookStatus.registeredWebhookUrl}
                        </p>
                      ) : null}
                      {webhookStatus.expectedWebhookUrl ? (
                        <p className="font-mono text-[11px] break-all text-muted-foreground">
                          Esperada (sem redirect): {webhookStatus.expectedWebhookUrl}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="font-mono text-[11px] break-all text-muted-foreground">
                      URL do webhook:{" "}
                      {webhookStatus.registeredWebhookUrl ??
                        webhookStatus.expectedWebhookUrl ??
                        "Não configurada"}
                    </p>
                  )}
                </div>
              ) : null}

              {canManageCredentials ? (
                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button
                    type="button"
                    size="sm"
                    disabled={isPending}
                    onClick={() =>
                      runAction(async () => {
                        const res = await registerInterWebhookAction(account.id);
                        if (res.success && res.data?.webhookUrl) {
                          setWebhookStatus({
                            expectedWebhookUrl: res.data.webhookUrl,
                            registeredWebhookUrl: res.data.webhookUrl,
                            isMismatch: false,
                            registeredRedirectsTo: null,
                          });
                        }
                        return res;
                      })
                    }
                  >
                    <WebhookIcon className="mr-1.5 size-4" />
                    {account.interWebhookRegisteredAt
                      ? "Re-registrar webhook"
                      : "Registrar webhook Inter"}
                  </Button>

                  {account.interWebhookRegisteredAt ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isPending}
                      onClick={() =>
                        runAction(async () => {
                          const res = await deleteInterWebhookAction(account.id);
                          if (res.success) {
                            setWebhookStatus((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    registeredWebhookUrl: null,
                                    isMismatch: false,
                                    registeredRedirectsTo: null,
                                  }
                                : null,
                            );
                          }
                          return res;
                        })
                      }
                    >
                      Remover webhook
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remover todas as credenciais mTLS e segredos do Banco Inter desta conta?",
                        )
                      ) {
                        runAction(() => removeInterCredentialsAction(account.id));
                      }
                    }}
                  >
                    <Trash2Icon className="mr-1 size-3.5" />
                    Desconectar
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {canManageCredentials ? (
            <form
              onSubmit={(e) => void handleUploadCredentials(e)}
              className="space-y-3 rounded-lg border p-4"
            >
              <div>
                <p className="text-sm font-semibold">
                  {account.hasInterCredentials
                    ? "Atualizar credenciais mTLS"
                    : "Configurar credenciais mTLS"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Gere a aplicação no Internet Banking PJ do Inter com permissões de Cobrança v3 e
                  Extrato v2. Os arquivos são cifrados antes de irem ao R2.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inter-client-id">Client ID *</Label>
                <Input
                  id="inter-client-id"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="UUID da aplicação no Inter"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inter-client-secret">Client Secret *</Label>
                <Input
                  id="inter-client-secret"
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="Segredo OAuth2 da aplicação"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="inter-cert-file">Certificado (.crt) *</Label>
                  <Input
                    id="inter-cert-file"
                    type="file"
                    accept=".crt,.pem"
                    onChange={(e) => setCertFile(e.target.files?.[0] ?? null)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="inter-key-file">Chave privada (.key) *</Label>
                  <Input
                    id="inter-key-file"
                    type="file"
                    accept=".key,.pem"
                    onChange={(e) => setKeyFile(e.target.files?.[0] ?? null)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="inter-scopes">Escopos OAuth2</Label>
                <Input
                  id="inter-scopes"
                  value={oauthScopes}
                  onChange={(e) => setOauthScopes(e.target.value)}
                />
              </div>

              <Button type="submit" size="sm" disabled={uploading || isPending}>
                <UploadIcon className="mr-1.5 size-4" />
                {uploading ? "Cifrando e enviando..." : "Salvar credenciais Inter"}
              </Button>
            </form>
          ) : (
            <p className="rounded-md border bg-muted/30 p-3 text-xs text-muted-foreground">
              Apenas administradores da empresa podem enviar ou remover credenciais mTLS e
              webhooks do Banco Inter.
            </p>
          )}

          <div className="space-y-2.5 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">Log de webhooks recebidos</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={handleLoadLogs}
              >
                {webhookEvents ? "Atualizar log" : "Ver últimos webhooks"}
              </Button>
            </div>

            {webhookEvents ? (
              webhookEvents.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nenhum evento de webhook recebido para esta conta até o momento.
                </p>
              ) : (
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="h-8 py-1 text-xs">Data</TableHead>
                        <TableHead className="h-8 py-1 text-xs">Ref.</TableHead>
                        <TableHead className="h-8 py-1 text-xs">Status</TableHead>
                        <TableHead className="h-8 py-1 text-xs">Detalhe</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {webhookEvents.map((ev) => (
                        <TableRow key={ev.id}>
                          <TableCell className="py-1.5 text-xs">
                            {new Date(ev.createdAt).toLocaleString("pt-BR")}
                          </TableCell>
                          <TableCell className="max-w-[110px] truncate py-1.5 font-mono text-xs">
                            {ev.externalEventId ?? "—"}
                          </TableCell>
                          <TableCell className="py-1.5 text-xs">
                            {bankWebhookEventStatusLabels[ev.status]}
                          </TableCell>
                          <TableCell className="max-w-[160px] truncate py-1.5 text-xs text-muted-foreground">
                            {ev.errorMessage ?? ev.resultDetail ?? "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
