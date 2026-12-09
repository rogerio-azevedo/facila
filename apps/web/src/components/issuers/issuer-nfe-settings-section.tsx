"use client";

import { useState, useTransition } from "react";
import {
  Activity,
  CheckCircle2,
  FileCode2,
  RefreshCw,
  Save,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";

import {
  consultIssuerSefazCadastroAction,
  saveIssuerNfeSettingsAction,
  testIssuerSefazStatusAction,
} from "@/actions/issuer-nfe-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type IssuerNfeSettingsSectionProps = {
  issuerId: string;
  municipalityUf: string;
  hasStateRegistration: boolean;
  hasCertificate: boolean;
  initialSettings: {
    enabled: boolean;
    crt: number;
    nfeEnvironment: "homologacao" | "producao";
    defaultSeries: number;
    nextNumber: number;
    defaultNatOp: string;
    defaultCsosn: string;
    defaultIcmsCst: string;
    defaultOrigin: number;
    pCredSn: number;
    defaultPisCst: string;
    defaultCofinsCst: string;
    respTecCnpj: string;
    respTecContact: string;
    respTecEmail: string;
    respTecPhone: string;
    ieCheckStatus: string | null;
    ieCheckMessage: string | null;
    ieCheckedAt: string | null;
  };
};

export function IssuerNfeSettingsSection({
  issuerId,
  municipalityUf,
  hasStateRegistration,
  hasCertificate,
  initialSettings,
}: IssuerNfeSettingsSectionProps) {
  const [enabled, setEnabled] = useState(initialSettings.enabled);
  const [crt, setCrt] = useState(String(initialSettings.crt));
  const [nfeEnvironment, setNfeEnvironment] = useState<"homologacao" | "producao">(
    initialSettings.nfeEnvironment,
  );
  const [defaultSeries, setDefaultSeries] = useState(String(initialSettings.defaultSeries));
  const [nextNumberOverride, setNextNumberOverride] = useState(
    String(initialSettings.nextNumber),
  );
  const [defaultNatOp, setDefaultNatOp] = useState(initialSettings.defaultNatOp);
  const [defaultCsosn, setDefaultCsosn] = useState(initialSettings.defaultCsosn);
  const [defaultOrigin, setDefaultOrigin] = useState(String(initialSettings.defaultOrigin));
  const [pCredSn, setPCredSn] = useState(String(initialSettings.pCredSn));
  const [defaultPisCst, setDefaultPisCst] = useState(initialSettings.defaultPisCst);
  const [defaultCofinsCst, setDefaultCofinsCst] = useState(initialSettings.defaultCofinsCst);
  const [respTecCnpj, setRespTecCnpj] = useState(initialSettings.respTecCnpj);
  const [respTecContact, setRespTecContact] = useState(initialSettings.respTecContact);
  const [respTecEmail, setRespTecEmail] = useState(initialSettings.respTecEmail);
  const [respTecPhone, setRespTecPhone] = useState(initialSettings.respTecPhone);

  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [isSaving, startSave] = useTransition();
  const [isTesting, startTest] = useTransition();
  const [isCheckingIe, startCheckIe] = useTransition();

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startSave(async () => {
      const res = await saveIssuerNfeSettingsAction({
        issuerId,
        enabled,
        crt: Number(crt),
        nfeEnvironment,
        defaultSeries: Number(defaultSeries),
        nextNumberOverride: nextNumberOverride.trim() ? Number(nextNumberOverride) : null,
        defaultNatOp,
        defaultCsosn,
        defaultIcmsCst: initialSettings.defaultIcmsCst,
        defaultOrigin: Number(defaultOrigin),
        pCredSn: Number(pCredSn || 0),
        defaultPisCst,
        defaultCofinsCst,
        defaultIpiCst: "53",
        defaultIpiCenq: "999",
        respTecCnpj: respTecCnpj || null,
        respTecContact: respTecContact || null,
        respTecEmail: respTecEmail || null,
        respTecPhone: respTecPhone || null,
      });

      if (res.ok) {
        setFeedback({ kind: "ok", text: res.message });
      } else {
        setFeedback({ kind: "error", text: res.error });
      }
    });
  }

  function handleTestSefaz() {
    setFeedback(null);
    startTest(async () => {
      const res = await testIssuerSefazStatusAction(issuerId, nfeEnvironment);
      setFeedback(
        res.ok
          ? { kind: "ok", text: res.message }
          : { kind: "error", text: res.error },
      );
    });
  }

  function handleCheckIe() {
    setFeedback(null);
    startCheckIe(async () => {
      const res = await consultIssuerSefazCadastroAction(issuerId);
      setFeedback(
        res.ok
          ? { kind: "ok", text: res.message }
          : { kind: "error", text: res.error },
      );
    });
  }

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold text-foreground">
              NF-e de Mercadorias (Modelo 55 · SEFAZ Direta)
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                enabled
                  ? "bg-success-soft text-success-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              {enabled ? "Habilitada" : "Desabilitada"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Transmissão nativa mTLS direto para a SEFAZ ({municipalityUf}) reutilizando o
            certificado digital A1 configurado acima, sem custo por nota.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasCertificate || isTesting}
            onClick={handleTestSefaz}
          >
            <Activity className="mr-1.5 h-3.5 w-3.5" />
            {isTesting ? "Testando..." : "Testar SEFAZ"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hasCertificate || isCheckingIe}
            onClick={handleCheckIe}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {isCheckingIe ? "Consultando IE..." : "Validar IE na SEFAZ"}
          </Button>
        </div>
      </div>

      {!hasStateRegistration ? (
        <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning-foreground">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <span>
            Preencha a <strong>Inscrição Estadual (IE)</strong> no formulário do emissor abaixo
            para ativar a emissão de NF-e (Modelo 55).
          </span>
        </div>
      ) : null}

      {initialSettings.ieCheckMessage ? (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            initialSettings.ieCheckStatus === "active"
              ? "border-success/30 bg-success-soft text-success-foreground"
              : "border-warning/30 bg-warning-soft text-warning-foreground"
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            Última verificação estadual: <strong>{initialSettings.ieCheckMessage}</strong>
          </span>
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-success/30 bg-success-soft text-success-foreground"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.kind === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <TriangleAlert className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <form onSubmit={handleSave} className="space-y-4">
        <label className="flex items-center gap-2.5 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-primary"
          />
          Habilitar emissão de NF-e (Modelo 55) para este emissor
        </label>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="nfe-env">Ambiente NF-e</Label>
            <select
              id="nfe-env"
              value={nfeEnvironment}
              onChange={(e) =>
                setNfeEnvironment(e.target.value as "homologacao" | "producao")
              }
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="homologacao">Homologação (Testes SEFAZ)</option>
              <option value="producao">Produção (Validade Jurídica)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-crt">CRT (Regime Tributário NF-e)</Label>
            <select
              id="nfe-crt"
              value={crt}
              onChange={(e) => setCrt(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="1">1 — Simples Nacional</option>
              <option value="4">4 — MEI (Microempreendedor Individual)</option>
              <option value="2">2 — Simples Nacional (Excesso Sublimite)</option>
              <option value="3">3 — Regime Normal (Lucro Presumido / Real)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-natop">Natureza da Operação Padrão</Label>
            <Input
              id="nfe-natop"
              value={defaultNatOp}
              onChange={(e) => setDefaultNatOp(e.target.value)}
              maxLength={60}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-series">Série NF-e Padrão</Label>
            <Input
              id="nfe-series"
              type="number"
              min={1}
              max={999}
              value={defaultSeries}
              onChange={(e) => setDefaultSeries(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-next">Próximo Número NF-e</Label>
            <Input
              id="nfe-next"
              type="number"
              min={1}
              max={999999999}
              value={nextNumberOverride}
              onChange={(e) => setNextNumberOverride(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-csosn">CSOSN Padrão (Simples/MEI)</Label>
            <select
              id="nfe-csosn"
              value={defaultCsosn}
              onChange={(e) => setDefaultCsosn(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="102">102 — Tributada sem permissão de crédito</option>
              <option value="101">101 — Tributada com permissão de crédito</option>
              <option value="103">103 — Isenção do ICMS por faixa de receita</option>
              <option value="300">300 — Imune</option>
              <option value="400">400 — Não tributada pelo Simples</option>
              <option value="500">500 — ICMS cobrado anteriormente por ST</option>
              <option value="900">900 — Outros</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-origin">Origem da Mercadoria Padrão</Label>
            <select
              id="nfe-origin"
              value={defaultOrigin}
              onChange={(e) => setDefaultOrigin(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="0">0 — Nacional</option>
              <option value="1">1 — Estrangeira (Importação direta)</option>
              <option value="2">2 — Estrangeira (Adquirida no mercado interno)</option>
              <option value="5">5 — Nacional (Conteúdo importação &lt;= 40%)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nfe-pcredsn">Alíquota Crédito SN (% pCredSN)</Label>
            <Input
              id="nfe-pcredsn"
              type="number"
              step="0.01"
              min={0}
              max={100}
              value={pCredSn}
              onChange={(e) => setPCredSn(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="nfe-pis">PIS CST</Label>
              <Input
                id="nfe-pis"
                maxLength={2}
                value={defaultPisCst}
                onChange={(e) => setDefaultPisCst(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nfe-cofins">COFINS CST</Label>
              <Input
                id="nfe-cofins"
                maxLength={2}
                value={defaultCofinsCst}
                onChange={(e) => setDefaultCofinsCst(e.target.value)}
              />
            </div>
          </div>
        </div>

        <details className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
            Responsável Técnico (infRespTec — opcional, obrigatório em alguns estados)
          </summary>
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="rt-cnpj" className="text-xs">
                CNPJ Software House
              </Label>
              <Input
                id="rt-cnpj"
                value={respTecCnpj}
                onChange={(e) => setRespTecCnpj(e.target.value)}
                placeholder="00.000.000/0001-00"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rt-contact" className="text-xs">
                Contato
              </Label>
              <Input
                id="rt-contact"
                value={respTecContact}
                onChange={(e) => setRespTecContact(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rt-email" className="text-xs">
                E-mail
              </Label>
              <Input
                id="rt-email"
                type="email"
                value={respTecEmail}
                onChange={(e) => setRespTecEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rt-phone" className="text-xs">
                Telefone
              </Label>
              <Input
                id="rt-phone"
                value={respTecPhone}
                onChange={(e) => setRespTecPhone(e.target.value)}
              />
            </div>
          </div>
        </details>

        <div className="flex justify-end">
          <Button type="submit" disabled={isSaving}>
            <Save className="mr-1.5 h-4 w-4" />
            {isSaving ? "Salvando..." : "Salvar configurações NF-e"}
          </Button>
        </div>
      </form>
    </section>
  );
}
