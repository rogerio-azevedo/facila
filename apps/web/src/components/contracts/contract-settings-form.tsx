"use client";

import { useState, useTransition } from "react";
import { CheckCircle2Icon, ClockIcon, PlugIcon, SaveIcon, ShieldCheckIcon } from "lucide-react";

import { updateCompanyContractSettingsAction } from "@/actions/company-contract-settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import type { PlatformCertificateStatus } from "@/server/contracts/pades-signer";
import type { SignatureProviderCapabilitySummary } from "@/server/contracts/signature-provider";
import type { TsaConfigurationStatus } from "@/server/contracts/tsa-rfc3161";

type ContractSettingsFormProps = {
  platformCertStatus: PlatformCertificateStatus;
  tsaStatus: TsaConfigurationStatus;
  providers: SignatureProviderCapabilitySummary[];
  initial: {
    codePrefix: string;
    defaultForumCity: string;
    defaultForumState: string;
    legalRepName: string;
    legalRepCpf: string;
    legalRepRole: string;
    legalRepEmail: string;
    defaultPadesIssuerId: string;
    sealWithPlatformCertificate: boolean;
    autoActivateContractOnSign: boolean;
    defaultExpirationDays: number;
  };
  issuers: Array<{ id: string; label: string; hasCertificate: boolean }>;
};

export function ContractSettingsForm({
  platformCertStatus,
  tsaStatus,
  providers,
  initial,
  issuers,
}: ContractSettingsFormProps) {
  const [isPending, startTransition] = useTransition();
  const [codePrefix, setCodePrefix] = useState(initial.codePrefix);
  const [defaultForumCity, setDefaultForumCity] = useState(initial.defaultForumCity);
  const [defaultForumState, setDefaultForumState] = useState(initial.defaultForumState);
  const [legalRepName, setLegalRepName] = useState(initial.legalRepName);
  const [legalRepCpf, setLegalRepCpf] = useState(initial.legalRepCpf);
  const [legalRepRole, setLegalRepRole] = useState(initial.legalRepRole);
  const [legalRepEmail, setLegalRepEmail] = useState(initial.legalRepEmail);
  const [defaultPadesIssuerId, setDefaultPadesIssuerId] = useState(
    initial.defaultPadesIssuerId || "none",
  );
  const [sealWithPlatformCertificate, setSealWithPlatformCertificate] = useState(
    initial.sealWithPlatformCertificate,
  );
  const [autoActivateContractOnSign, setAutoActivateContractOnSign] = useState(
    initial.autoActivateContractOnSign,
  );
  const [defaultExpirationDays, setDefaultExpirationDays] = useState(
    String(initial.defaultExpirationDays),
  );
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await updateCompanyContractSettingsAction({
        codePrefix,
        defaultForumCity,
        defaultForumState,
        legalRepName,
        legalRepCpf,
        legalRepRole,
        legalRepEmail,
        defaultPadesIssuerId: defaultPadesIssuerId === "none" ? null : defaultPadesIssuerId,
        sealWithPlatformCertificate,
        autoActivateContractOnSign,
        defaultExpirationDays: Number(defaultExpirationDays) || 30,
        expiryAlertDays: [60, 30, 15],
        signatureReminderDays: [3, 7],
      });
      if (!res.success) {
        setFeedback({ kind: "err", text: res.error ?? "Erro ao salvar configurações." });
        return;
      }
      setFeedback({ kind: "ok", text: "Configurações de contratos atualizadas com sucesso!" });
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-navy">Numeração, Foro e Representante Legal</CardTitle>
          <p className="text-xs text-muted-foreground">
            Estes dados preenchem automaticamente as variáveis dos modelos e pré-configuram a
            assinatura da Contratada nos novos contratos.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-prefix">Prefixo dos documentos</Label>
              <Input
                id="cfg-prefix"
                value={codePrefix}
                onChange={(e) => setCodePrefix(e.target.value)}
                placeholder="CTR"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-city">Cidade do Foro padrão</Label>
              <Input
                id="cfg-city"
                value={defaultForumCity}
                onChange={(e) => setDefaultForumCity(e.target.value)}
                placeholder="Ex.: São Paulo"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-uf">UF</Label>
              <Input
                id="cfg-uf"
                maxLength={2}
                value={defaultForumState}
                onChange={(e) => setDefaultForumState(e.target.value.toUpperCase())}
                placeholder="SP"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-rep-name">Nome do representante legal da empresa</Label>
              <Input
                id="cfg-rep-name"
                value={legalRepName}
                onChange={(e) => setLegalRepName(e.target.value)}
                placeholder="Ex.: Rogério Silva"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-rep-role">Cargo / Qualificação</Label>
              <Input
                id="cfg-rep-role"
                value={legalRepRole}
                onChange={(e) => setLegalRepRole(e.target.value)}
                placeholder="Ex.: Sócio Administrador"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-rep-cpf">CPF do representante legal</Label>
              <Input
                id="cfg-rep-cpf"
                value={legalRepCpf}
                onChange={(e) => setLegalRepCpf(e.target.value)}
                placeholder="000.000.000-00"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cfg-rep-email">E-mail do representante (para receber convite/OTP)</Label>
              <Input
                id="cfg-rep-email"
                type="email"
                value={legalRepEmail}
                onChange={(e) => setLegalRepEmail(e.target.value)}
                placeholder="diretoria@empresa.com.br"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-navy">
            <ShieldCheckIcon className="size-4 text-primary" />
            Regras de Assinatura Eletrônica &amp; Selagem PAdES
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cfg-exp">Validade padrão do link de assinatura (dias)</Label>
              <Input
                id="cfg-exp"
                type="number"
                min={1}
                max={365}
                value={defaultExpirationDays}
                onChange={(e) => setDefaultExpirationDays(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Emissor com Certificado A1 (Selagem PAdES ICP-Brasil)</Label>
              <Select value={defaultPadesIssuerId} onValueChange={setDefaultPadesIssuerId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum (usar certificado da Plataforma Fácila)</SelectItem>
                  {issuers.map((iss) => (
                    <SelectItem key={iss.id} value={iss.id}>
                      {iss.label} {iss.hasCertificate ? "(A1 configurado)" : "(sem A1)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div
            className={
              platformCertStatus.valid
                ? "rounded-lg border border-success/40 bg-success-soft px-3.5 py-2.5 text-xs text-success"
                : "rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground"
            }
          >
            {platformCertStatus.valid ? (
              <p>
                <strong>Certificado A1 Institucional da Plataforma Fácila ativo:</strong>{" "}
                <span className="font-mono">{platformCertStatus.subjectCn}</span> (válido até{" "}
                {platformCertStatus.expiresAt
                  ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
                      new Date(platformCertStatus.expiresAt),
                    )
                  : "—"}
                ).
              </p>
            ) : platformCertStatus.configured ? (
              <p className="text-destructive">
                <strong>Certificado A1 da Plataforma com erro:</strong> {platformCertStatus.error}
              </p>
            ) : (
              <p>
                <strong>Certificado A1 Institucional da Plataforma:</strong> ainda não configurado no
                ambiente (defina <code className="font-mono">FACILA_PLATFORM_SIGNING_CERT_PFX_BASE64</code> e{" "}
                <code className="font-mono">FACILA_PLATFORM_SIGNING_CERT_PASSWORD</code> ou selecione um Emissor com A1 acima).
              </p>
            )}
          </div>

          <div className="space-y-2.5 pt-1 text-sm">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={sealWithPlatformCertificate}
                onChange={(e) => setSealWithPlatformCertificate(e.target.checked)}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <strong className="text-foreground">
                  Usar certificado institucional da Plataforma Fácila como provedor de integridade
                </strong>
                <span className="block text-xs text-muted-foreground">
                  Sela o PDF finalizado como terceiro independente (Art. 784, § 4º do CPC), mesmo
                  para empresas sem certificado A1 próprio cadastrado.
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={autoActivateContractOnSign}
                onChange={(e) => setAutoActivateContractOnSign(e.target.checked)}
                className="mt-0.5 size-4 accent-primary"
              />
              <span>
                <strong className="text-foreground">
                  Ativar contrato financeiro automaticamente quando todos assinarem
                </strong>
                <span className="block text-xs text-muted-foreground">
                  Quando desmarcado, o contrato aguarda ativação manual do backoffice antes de
                  entrar em lotes de faturamento.
                </span>
              </span>
            </label>
          </div>

          {feedback ? (
            <p
              className={
                feedback.kind === "ok"
                  ? "text-sm font-medium text-success"
                  : "text-sm font-medium text-destructive"
              }
            >
              {feedback.text}
            </p>
          ) : null}

          <div className="flex justify-end">
            <Button type="submit" disabled={isPending}>
              <SaveIcon className="size-4" />
              {isPending ? "Salvando..." : "Salvar configurações"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Status de Carimbo do Tempo (ACT RFC 3161) e Provedores Plugáveis */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-navy">
            <PlugIcon className="size-4 text-primary" />
            Carimbo do Tempo (ACT RFC 3161) &amp; Provedores de Assinatura
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Camada de integridade temporal oficial e conectores plugáveis de assinatura eletrônica.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            className={
              tsaStatus.configured
                ? "rounded-lg border border-success/40 bg-success-soft px-3.5 py-2.5 text-xs text-success"
                : "rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground"
            }
          >
            <div className="flex items-start gap-2">
              <ClockIcon className="mt-0.5 size-4 shrink-0" />
              {tsaStatus.configured ? (
                <p>
                  <strong>Carimbo do Tempo RFC 3161 ativo:</strong>{" "}
                  <span>{tsaStatus.providerLabel}</span>{" "}
                  {tsaStatus.endpointHost ? (
                    <span className="font-mono">({tsaStatus.endpointHost})</span>
                  ) : null}
                  . Todo contrato finalizado receberá token binário <code className="font-mono">.tsr</code>{" "}
                  verificável offline e no portal público.
                </p>
              ) : (
                <p>
                  <strong>Carimbo do Tempo RFC 3161 (ACT ICP-Brasil):</strong> opcional — não
                  configurado no ambiente. Para ativar, defina{" "}
                  <code className="font-mono">FACILA_TSA_URL</code> (e opcionalmente{" "}
                  <code className="font-mono">FACILA_TSA_PROVIDER_LABEL</code> / credenciais Basic ou
                  Bearer) nas variáveis de ambiente.
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-2.5 md:grid-cols-2">
            {providers.map((provider) => (
              <div
                key={provider.id}
                className={
                  provider.active
                    ? "rounded-lg border border-primary/40 bg-sky/15 p-3 text-xs"
                    : "rounded-lg border bg-background/60 p-3 text-xs"
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-navy">{provider.displayName}</p>
                  {provider.active ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                      <CheckCircle2Icon className="size-3" />
                      Ativo
                    </span>
                  ) : (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
                      {provider.configured ? "Configurado" : "Opcional"}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{provider.description}</p>
                <p className="mt-1.5 font-mono text-[10px] text-foreground">{provider.statusNote}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
