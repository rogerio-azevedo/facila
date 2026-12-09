"use client";

import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  KeyRoundIcon,
  MicIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
  SparklesIcon,
  Trash2Icon,
  ZapIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  saveCompanyAiSettingsAction,
  testCompanyGeminiKeyAction,
} from "@/actions/company-ai-settings";
import { revokeCompanyMobileSessionAction } from "@/actions/mobile-sessions";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Props = {
  platformKeyConfigured: boolean;
  settings: {
    enabled: boolean;
    voiceCloseEnabled: boolean;
    mode: "platform_included" | "byok";
    model: "gemini-2.5-flash-lite" | "gemini-2.5-flash";
    hasByokKey: boolean;
    apiKeyLast4: string | null;
    monthlyIncludedQuota: number;
  };
  monthlyUsage: {
    successCount: number;
    platformIncludedCount: number;
    byokCount: number;
    totalEstimatedCostUsd: number;
    totalInputTokens: number;
    totalOutputTokens: number;
  };
  recentLogs: Array<{
    id: string;
    userName: string;
    billingMode: "platform_included" | "byok";
    model: string;
    audioDurationSeconds: number | null;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    status: "success" | "error" | "quota_exceeded";
    errorMessage: string | null;
    createdAt: string;
  }>;
  mobileSessions: Array<{
    id: string;
    userId: string;
    userName: string;
    deviceName: string;
    platform: "ios" | "android" | "web";
    appVersion: string | null;
    lastSyncAt: string | null;
    lastUsedAt: string;
  }>;
};

export function ServiceOrdersAiSettingsWorkspace({
  platformKeyConfigured,
  settings,
  monthlyUsage,
  recentLogs,
  mobileSessions,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  const [enabled, setEnabled] = useState(settings.enabled);
  const [voiceCloseEnabled, setVoiceCloseEnabled] = useState(settings.voiceCloseEnabled);
  const [mode, setMode] = useState<"platform_included" | "byok">(settings.mode);
  const [model, setModel] = useState<"gemini-2.5-flash-lite" | "gemini-2.5-flash">(
    settings.model,
  );
  const [apiKey, setApiKey] = useState("");

  const quotaRatio =
    settings.monthlyIncludedQuota > 0
      ? Math.min(100, Math.round((monthlyUsage.platformIncludedCount / settings.monthlyIncludedQuota) * 100))
      : 0;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveCompanyAiSettingsAction({
        enabled,
        voiceCloseEnabled,
        mode,
        model,
        apiKey: apiKey.trim() || undefined,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setApiKey("");
        setFeedback({ kind: "success", text: res.message ?? "Salvo com sucesso!" });
        router.refresh();
      }
    });
  }

  function handleTestKey() {
    setFeedback(null);
    startTransition(async () => {
      const res = await testCompanyGeminiKeyAction(apiKey.trim() || null);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: res.message ?? "Chave validada!" });
      }
    });
  }

  function handleClearByokKey() {
    setFeedback(null);
    startTransition(async () => {
      const res = await saveCompanyAiSettingsAction({
        enabled,
        voiceCloseEnabled,
        mode: "platform_included",
        model,
        clearApiKey: true,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setMode("platform_included");
        setApiKey("");
        setFeedback({
          kind: "success",
          text: "Chave própria removida. Voltamos para o modo cota incluída do Facila.",
        });
        router.refresh();
      }
    });
  }

  function handleRevokeMobileSession(sessionId: string, userId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await revokeCompanyMobileSessionAction(sessionId, userId);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: "Sessão mobile revogada." });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="IA por Voz (Gemini) & App Mobile"
        description="Configure o fechamento inteligente de OS por áudio (cota incluída ou chave própria BYOK) e acompanhe dispositivos de campo conectados."
        actions={
          <Button variant="outline" size="sm" asChild className="gap-1.5">
            <Link href="/service-orders/settings">
              <ArrowLeftIcon className="h-4 w-4" />
              Voltar às Configurações de OS
            </Link>
          </Button>
        }
      />

      {feedback ? (
        <div
          className={`rounded-lg border px-4 py-3 text-sm font-medium ${
            feedback.kind === "success"
              ? "border-primary/30 bg-sky/25 text-navy"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* KPIs de Cota e Custo */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <MicIcon className="h-4 w-4 text-primary" />
              Fechamentos por Voz no Mês
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-navy">
                {monthlyUsage.successCount}
              </span>
              <span className="text-xs text-muted-foreground">
                {mode === "byok"
                  ? "Ilimitado (BYOK)"
                  : `${monthlyUsage.platformIncludedCount} / ${settings.monthlyIncludedQuota} incluídos`}
              </span>
            </div>
            {mode === "platform_included" ? (
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${quotaRatio}%` }}
                />
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <ZapIcon className="h-4 w-4 text-navy" />
              Custo Estimado (Mês Atual)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              US$ {monthlyUsage.totalEstimatedCostUsd.toFixed(4)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              ~R$ {(monthlyUsage.totalEstimatedCostUsd * 5.8).toFixed(2)} ({monthlyUsage.totalInputTokens.toLocaleString("pt-BR")} in /{" "}
              {monthlyUsage.totalOutputTokens.toLocaleString("pt-BR")} out tokens)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <SmartphoneIcon className="h-4 w-4 text-primary" />
              Apps de Campo Conectados
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{mobileSessions.length}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Sessões ativas com sincronização offline-first
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Formulário de Configuração & BYOK */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <SparklesIcon className="h-4 w-4 text-primary" />
            Motor Google Gemini — Modo de Faturamento e Chave Própria (BYOK)
          </CardTitle>
          <CardDescription>
            O Google Gemini 2.5 Flash-Lite aceita áudio nativo com custo médio de ~R$ 0,005 por OS.
            Use a cota incluída do Facila ou conecte a chave API do Google AI Studio da própria empresa para uso ilimitado.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="flex flex-wrap gap-6">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Habilitar recursos de IA nesta empresa
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={voiceCloseEnabled}
                  onChange={(e) => setVoiceCloseEnabled(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Permitir fechamento de OS por voz (Web e App Mobile)
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Modo de operação</Label>
                <Select
                  value={mode}
                  onValueChange={(v) => setMode(v as "platform_included" | "byok")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="platform_included">
                      Incluído no Facila ({settings.monthlyIncludedQuota} OS/mês)
                    </SelectItem>
                    <SelectItem value="byok">
                      Chave Própria Google Gemini (BYOK — sem limite Facila)
                    </SelectItem>
                  </SelectContent>
                </Select>
                {mode === "platform_included" && !platformKeyConfigured ? (
                  <p className="text-xs text-warning">
                    Aviso: a variável <code>GEMINI_API_KEY</code> ainda não está definida no servidor.
                    Defina-a ou use o modo BYOK abaixo.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label>Modelo Gemini</Label>
                <Select
                  value={model}
                  onValueChange={(v) =>
                    setModel(v as "gemini-2.5-flash-lite" | "gemini-2.5-flash")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gemini-2.5-flash-lite">
                      gemini-2.5-flash-lite (Recomendado — mais rápido e econômico)
                    </SelectItem>
                    <SelectItem value="gemini-2.5-flash">
                      gemini-2.5-flash (Maior raciocínio para laudos longos)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Bloco BYOK */}
            <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRoundIcon className="h-4 w-4 text-navy" />
                  <h3 className="text-sm font-semibold text-navy">
                    Chave API Google AI Studio (BYOK)
                  </h3>
                  {settings.hasByokKey ? (
                    <span className="inline-flex items-center rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">
                      <CheckCircle2Icon className="mr-1 h-3 w-3" />
                      Salva (••••{settings.apiKeyLast4})
                    </span>
                  ) : null}
                </div>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Gerar chave no Google AI Studio
                  <ExternalLinkIcon className="h-3 w-3" />
                </a>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    settings.hasByokKey
                      ? `Chave criptografada ativa (••••${settings.apiKeyLast4}). Digite nova chave para substituir...`
                      : "AIzaSy..."
                  }
                  className="flex-1 font-mono text-xs"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={handleTestKey}
                >
                  Testar conexão
                </Button>
                {settings.hasByokKey ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={isPending}
                    onClick={handleClearByokKey}
                  >
                    Remover chave
                  </Button>
                ) : null}
              </div>

              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheckIcon className="h-3.5 w-3.5 text-primary" />
                Armazenada com criptografia AES-256-GCM no banco e nunca exposta aos dispositivos móveis ou clientes.
              </p>
            </div>

            <div className="flex justify-end">
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar configurações de IA"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Sessões Mobile Ativas */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <SmartphoneIcon className="h-4 w-4 text-primary" />
            Dispositivos Conectados (App Facila Campo)
          </CardTitle>
          <CardDescription>
            Revogue imediatamente qualquer celular perdido ou técnico desligado da equipe.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mobileSessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum dispositivo autenticado via API Mobile ainda.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {mobileSessions.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {session.userName}{" "}
                      <span className="text-xs text-muted-foreground">
                        • {session.deviceName} ({session.platform.toUpperCase()}
                        {session.appVersion ? ` v${session.appVersion}` : ""})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Último uso:{" "}
                      {new Intl.DateTimeFormat("pt-BR", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(session.lastUsedAt))}
                      {session.lastSyncAt
                        ? ` • Último sync: ${new Intl.DateTimeFormat("pt-BR", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(session.lastSyncAt))}`
                        : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="gap-1 text-destructive hover:text-destructive"
                    disabled={isPending}
                    onClick={() => handleRevokeMobileSession(session.id, session.userId)}
                  >
                    <Trash2Icon className="h-3.5 w-3.5" />
                    Revogar
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Auditoria de Uso da IA */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Histórico Recente de Fechamentos por Voz</CardTitle>
        </CardHeader>
        <CardContent>
          {recentLogs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum fechamento por voz registrado ainda. Abra qualquer OS e clique em &ldquo;Fechar por Voz (IA)&rdquo; para testar!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Data</th>
                    <th className="py-2 pr-3 font-medium">Usuário</th>
                    <th className="py-2 pr-3 font-medium">Modo / Modelo</th>
                    <th className="py-2 pr-3 font-medium">Tokens</th>
                    <th className="py-2 pr-3 font-medium">Custo Est.</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(log.createdAt))}
                      </td>
                      <td className="py-2 pr-3 font-medium text-foreground">{log.userName}</td>
                      <td className="py-2 pr-3">
                        <span className="font-mono">{log.model}</span>{" "}
                        <span className="ml-1 inline-flex rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {log.billingMode === "byok" ? "BYOK" : "Incluído"}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {log.inputTokens} / {log.outputTokens}
                      </td>
                      <td className="py-2 pr-3 font-mono">
                        US$ {log.estimatedCostUsd.toFixed(5)}
                      </td>
                      <td className="py-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            log.status === "success"
                              ? "bg-success-soft text-success"
                              : "bg-destructive/15 text-destructive"
                          }`}
                        >
                          {log.status === "success"
                            ? "OK"
                            : log.status === "quota_exceeded"
                              ? "Cota"
                              : "Erro"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
