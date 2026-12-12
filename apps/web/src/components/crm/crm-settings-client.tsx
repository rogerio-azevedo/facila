"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowLeftIcon, PlusIcon, SaveIcon } from "lucide-react";

import { saveCompanyCrmSettingsAction } from "@/actions/company-crm-settings";
import {
  createCrmLossReasonAction,
  toggleCrmLossReasonAction,
} from "@/actions/crm-loss-reasons";
import { updateCrmPipelineStageAction } from "@/actions/crm-pipeline-stages";
import { createCrmPipelineAction } from "@/actions/crm-pipelines";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type CrmSettingsClientProps = {
  settings: {
    enabled: boolean;
    allowSalesCreateClient: boolean;
    allowSalesViewTeamAnalytics: boolean;
    defaultFirstResponseSlaMinutes: number;
    inactiveClientDays: number;
    proposalValidDaysDefault: number;
    whatsappDefaultTemplate: string;
    proposalTermsDefault: string | null;
    proposalEmailSubjectTemplate: string;
    proposalEmailBodyTemplate: string;
    autoMoveStageOnProposalSent: boolean;
    notifyOwnerOnProposalEvents: boolean;
    allowSalesViewMargin: boolean;
    timezone: string;
  };
  pipelines: Array<{ id: string; name: string; isDefault: boolean }>;
  stages: Array<{
    id: string;
    pipelineId: string;
    name: string;
    kind: "open" | "won" | "lost";
    probabilityPercent: number;
    rottingDays: number | null;
  }>;
  lossReasons: Array<{ id: string; name: string; isActive: boolean }>;
};

export function CrmSettingsClient({
  settings,
  pipelines,
  stages,
  lossReasons,
}: CrmSettingsClientProps) {
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(settings.enabled);
  const [allowSalesCreateClient, setAllowSalesCreateClient] = useState(
    settings.allowSalesCreateClient,
  );
  const [allowSalesViewTeamAnalytics, setAllowSalesViewTeamAnalytics] = useState(
    settings.allowSalesViewTeamAnalytics,
  );
  const [slaMinutes, setSlaMinutes] = useState(settings.defaultFirstResponseSlaMinutes);
  const [inactiveDays, setInactiveDays] = useState(settings.inactiveClientDays);
  const [proposalValidDays, setProposalValidDays] = useState(settings.proposalValidDaysDefault);
  const [waTemplate, setWaTemplate] = useState(settings.whatsappDefaultTemplate);
  const [proposalTerms, setProposalTerms] = useState(settings.proposalTermsDefault ?? "");
  const [emailSubjectTemplate, setEmailSubjectTemplate] = useState(
    settings.proposalEmailSubjectTemplate,
  );
  const [emailBodyTemplate, setEmailBodyTemplate] = useState(settings.proposalEmailBodyTemplate);
  const [autoMoveStageOnSend, setAutoMoveStageOnSend] = useState(
    settings.autoMoveStageOnProposalSent,
  );
  const [notifyOwnerOnEvents, setNotifyOwnerOnEvents] = useState(
    settings.notifyOwnerOnProposalEvents,
  );
  const [allowSalesViewMargin, setAllowSalesViewMargin] = useState(settings.allowSalesViewMargin);

  const [newPipelineName, setNewPipelineName] = useState("");
  const [newReasonName, setNewReasonName] = useState("");

  function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await saveCompanyCrmSettingsAction({
        enabled,
        allowSalesCreateClient,
        allowSalesViewTeamAnalytics,
        defaultFirstResponseSlaMinutes: slaMinutes,
        inactiveClientDays: inactiveDays,
        proposalValidDaysDefault: proposalValidDays,
        whatsappDefaultTemplate: waTemplate,
        proposalTermsDefault: proposalTerms.trim() || null,
        proposalEmailSubjectTemplate: emailSubjectTemplate,
        proposalEmailBodyTemplate: emailBodyTemplate,
        autoMoveStageOnProposalSent: autoMoveStageOnSend,
        notifyOwnerOnProposalEvents: notifyOwnerOnEvents,
        allowSalesViewMargin,
        timezone: settings.timezone,
      });
      if (!res.success) setError(res.error);
      else setFeedback("Configurações do CRM salvas!");
    });
  }

  function handleAddPipeline(e: React.FormEvent) {
    e.preventDefault();
    if (!newPipelineName.trim()) return;
    startTransition(async () => {
      const res = await createCrmPipelineAction({ name: newPipelineName.trim() });
      if (!res.success) setError(res.error);
      else {
        setNewPipelineName("");
        setFeedback("Novo funil criado com etapas padrão!");
      }
    });
  }

  function handleAddReason(e: React.FormEvent) {
    e.preventDefault();
    if (!newReasonName.trim()) return;
    startTransition(async () => {
      const res = await createCrmLossReasonAction({ name: newReasonName.trim(), isActive: true });
      if (!res.success) setError(res.error);
      else {
        setNewReasonName("");
        setFeedback("Motivo de perda adicionado!");
      }
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Configurações do CRM"
        description="Governança, permissões comerciais, etapas/probabilidades e motivos de perda."
        actions={
          <Button size="sm" variant="outline" asChild>
            <Link href="/crm">
              <ArrowLeftIcon className="mr-1.5 size-4" />
              Voltar ao CRM
            </Link>
          </Button>
        }
      />

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-xs font-medium text-destructive">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div className="rounded-lg border border-success/30 bg-success-soft px-4 py-2 text-xs font-medium text-success">
          {feedback}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Regras Gerais &amp; Permissões Comerciais</CardTitle>
          <CardDescription>
            Controle a ativação do módulo e o que o papel Vendedor pode executar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div className="space-y-2.5">
              <label className="flex items-center gap-2.5 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                Módulo CRM ativo para esta empresa
              </label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={allowSalesCreateClient}
                  onChange={(e) => setAllowSalesCreateClient(e.target.checked)}
                />
                Permitir que Vendedores criem cliente básico no ERP ao ganhar venda (com lote
                desabilitado)
              </label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={allowSalesViewTeamAnalytics}
                  onChange={(e) => setAllowSalesViewTeamAnalytics(e.target.checked)}
                />
                Permitir que Vendedores visualizem indicadores consolidados da equipe inteira
              </label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={autoMoveStageOnSend}
                  onChange={(e) => setAutoMoveStageOnSend(e.target.checked)}
                />
                Avançar automaticamente a negociação para &ldquo;Proposta / Orçamento&rdquo; ao enviar
              </label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={notifyOwnerOnEvents}
                  onChange={(e) => setNotifyOwnerOnEvents(e.target.checked)}
                />
                Notificar consultor por e-mail quando o cliente abrir, aprovar ou pedir ajuste no
                orçamento
              </label>
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={allowSalesViewMargin}
                  onChange={(e) => setAllowSalesViewMargin(e.target.checked)}
                />
                Permitir que Vendedores visualizem custo e margem estimada no editor de orçamento
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label className="text-xs">SLA 1º contato (minutos)</Label>
                <Input
                  type="number"
                  min={5}
                  value={slaMinutes}
                  onChange={(e) => setSlaMinutes(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Dias para cliente inativo (Mapa)</Label>
                <Input
                  type="number"
                  min={7}
                  value={inactiveDays}
                  onChange={(e) => setInactiveDays(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Validade padrão de propostas (dias)</Label>
                <Input
                  type="number"
                  min={1}
                  value={proposalValidDays}
                  onChange={(e) => setProposalValidDays(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">
                Template padrão de WhatsApp (variáveis: {"{{contato}}"}, {"{{vendedor}}"},{" "}
                {"{{empresa}}"})
              </Label>
              <Input value={waTemplate} onChange={(e) => setWaTemplate(e.target.value)} />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Termos comerciais padrão nas propostas</Label>
              <textarea
                rows={3}
                value={proposalTerms}
                onChange={(e) => setProposalTerms(e.target.value)}
                placeholder="Garantia, prazos de entrega/instalação, condições gerais..."
                className="w-full rounded-md border bg-background px-3 py-2 text-xs"
              />
            </div>

            <div className="grid gap-3 border-t pt-3 sm:grid-cols-1">
              <div className="space-y-1">
                <Label className="text-xs">
                  Assunto padrão do e-mail de envio (variáveis: {"{{proposta}}"}, {"{{titulo}}"},{" "}
                  {"{{empresa}}"}, {"{{contato}}"})
                </Label>
                <Input
                  value={emailSubjectTemplate}
                  onChange={(e) => setEmailSubjectTemplate(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">
                  Mensagem padrão do e-mail de envio (variáveis: {"{{contato}}"}, {"{{proposta}}"},{" "}
                  {"{{valor}}"}, {"{{validade}}"}, {"{{empresa}}"}, {"{{vendedor}}"})
                </Label>
                <textarea
                  rows={4}
                  value={emailBodyTemplate}
                  onChange={(e) => setEmailBodyTemplate(e.target.value)}
                  className="w-full rounded-md border bg-background px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={isPending} className="gap-1.5">
                <SaveIcon className="size-4" />
                Salvar configurações
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Funis & Etapas (Probabilidades + Deal Rotting) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Funis, Probabilidades &amp; Deal Rotting</CardTitle>
          <CardDescription>
            Ajuste a probabilidade (usada no Forecast Ponderado) e o limite de dias parados por
            etapa.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {pipelines.map((pipeline) => {
            const pipeStages = stages.filter((s) => s.pipelineId === pipeline.id && s.kind === "open");
            return (
              <div key={pipeline.id} className="space-y-2 rounded-lg border p-3.5">
                <p className="text-sm font-semibold text-navy">
                  {pipeline.name}{" "}
                  {pipeline.isDefault ? (
                    <span className="ml-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      Padrão
                    </span>
                  ) : null}
                </p>
                <div className="space-y-2">
                  {pipeStages.map((stage) => (
                    <StageRowEditor
                      key={stage.id}
                      stage={stage}
                      onSaved={() => setFeedback(`Etapa "${stage.name}" atualizada!`)}
                    />
                  ))}
                </div>
              </div>
            );
          })}

          <form onSubmit={handleAddPipeline} className="flex gap-2">
            <Input
              value={newPipelineName}
              onChange={(e) => setNewPipelineName(e.target.value)}
              placeholder="Criar novo funil (ex.: Renovação / Expansão de Carteira)"
              className="max-w-md text-xs"
            />
            <Button type="submit" size="sm" variant="outline" disabled={isPending}>
              <PlusIcon className="mr-1 size-3.5" />
              Novo funil
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Catálogo de Motivos de Perda */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Motivos de Perda</CardTitle>
          <CardDescription>
            Usados obrigatoriamente ao marcar uma oportunidade como perdida para alimentar o BI.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {lossReasons.map((reason) => (
              <button
                key={reason.id}
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    await toggleCrmLossReasonAction(reason.id, !reason.isActive);
                  })
                }
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  reason.isActive
                    ? "border-primary/30 bg-accent/40 text-foreground"
                    : "bg-muted text-muted-foreground line-through opacity-60"
                }`}
                title={reason.isActive ? "Clique para desativar" : "Clique para reativar"}
              >
                {reason.name}
              </button>
            ))}
          </div>
          <form onSubmit={handleAddReason} className="flex gap-2">
            <Input
              value={newReasonName}
              onChange={(e) => setNewReasonName(e.target.value)}
              placeholder="Novo motivo de perda..."
              className="max-w-sm text-xs"
            />
            <Button type="submit" size="sm" variant="outline" disabled={isPending}>
              <PlusIcon className="mr-1 size-3.5" />
              Adicionar
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function StageRowEditor({
  stage,
  onSaved,
}: {
  stage: { id: string; name: string; probabilityPercent: number; rottingDays: number | null };
  onSaved: () => void;
}) {
  const [name, setName] = useState(stage.name);
  const [prob, setProb] = useState(stage.probabilityPercent);
  const [rotting, setRotting] = useState(stage.rottingDays ?? 0);
  const [saving, startTransition] = useTransition();

  return (
    <div className="grid items-center gap-2 sm:grid-cols-12">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="h-8 text-xs sm:col-span-5"
      />
      <div className="flex items-center gap-1 sm:col-span-3">
        <Input
          type="number"
          min={0}
          max={100}
          value={prob}
          onChange={(e) => setProb(Number(e.target.value))}
          className="h-8 text-xs"
        />
        <span className="text-[11px] text-muted-foreground">%</span>
      </div>
      <div className="flex items-center gap-1 sm:col-span-3">
        <Input
          type="number"
          min={0}
          max={365}
          value={rotting}
          onChange={(e) => setRotting(Number(e.target.value))}
          className="h-8 text-xs"
        />
        <span className="text-[11px] text-muted-foreground">dias</span>
      </div>
      <div className="sm:col-span-1 flex justify-end">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 px-2 text-xs"
          disabled={saving}
          onClick={() =>
            startTransition(async () => {
              const res = await updateCrmPipelineStageAction(stage.id, {
                name,
                probabilityPercent: prob,
                rottingDays: rotting > 0 ? rotting : null,
              });
              if (res.success) onSaved();
            })
          }
        >
          Salvar
        </Button>
      </div>
    </div>
  );
}
