"use client";

import type {
  ServiceOrderBillingMode,
  ServiceOrderCategory,
  ServiceOrderSegmentPack,
} from "@facila/shared";
import { ArrowLeftIcon, PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createChecklistTemplateAction,
  deleteChecklistTemplateAction,
} from "@/actions/checklist-templates";
import {
  createServiceOrderTypeAction,
  deleteServiceOrderTypeAction,
  installSegmentPackAction,
} from "@/actions/service-order-types";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  SEGMENT_PACK_DEFINITIONS,
  serviceOrderBillingModeLabels,
  serviceOrderCategoryLabels,
} from "@/lib/service-orders-helpers";
import type { ChecklistTemplateRecord } from "@/server/dal/checklist-templates";
import type { ServiceOrderTypeRecord } from "@/server/dal/service-order-types";

type Props = {
  types: ServiceOrderTypeRecord[];
  checklists: ChecklistTemplateRecord[];
};

export function ServiceOrdersSettingsWorkspace({ types, checklists }: Props) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // New Type
  const [typeName, setTypeName] = useState("");
  const [category, setCategory] = useState<ServiceOrderCategory>("corrective");
  const [slaResp, setSlaResp] = useState("4");
  const [slaRes, setSlaRes] = useState("24");
  const [billingMode, setBillingMode] = useState<ServiceOrderBillingMode>("billable_now");
  const [checklistId, setChecklistId] = useState("");
  const [requiresQuote, setRequiresQuote] = useState(false);

  // New Checklist
  const [clName, setClName] = useState("");
  const [clLines, setClLines] = useState(
    "Verificar funcionamento geral\nTestar conexões e alimentação\nRegistrar foto do serviço concluído",
  );

  function handleInstallPack(key: ServiceOrderSegmentPack) {
    setFeedback(null);
    startTransition(async () => {
      const res = await installSegmentPackAction(key);
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: "Pack instalado com sucesso!" });
        router.refresh();
      }
    });
  }

  function handleCreateType(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createServiceOrderTypeAction({
        name: typeName,
        category,
        defaultSlaResponseHours: Number(slaResp || 4),
        defaultSlaResolutionHours: Number(slaRes || 24),
        defaultBillingMode: billingMode,
        defaultChecklistTemplateId: checklistId || null,
        requiresQuoteApproval: requiresQuote,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setTypeName("");
        setFeedback({ kind: "success", text: "Tipo de OS criado." });
        router.refresh();
      }
    });
  }

  function handleCreateChecklist(e: React.FormEvent) {
    e.preventDefault();
    const items = clLines
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((label, idx) => ({
        id: `item-${Date.now()}-${idx}`,
        label,
        type: "ok_fail" as const,
        required: true,
        onFail: { requirePhoto: true, requireNote: true },
      }));

    setFeedback(null);
    startTransition(async () => {
      const res = await createChecklistTemplateAction({
        name: clName,
        itemsSchema: items,
      });
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setClName("");
        setFeedback({ kind: "success", text: "Modelo de checklist criado." });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tipos de OS, Checklists & Packs"
        description="Adapte o módulo de Ordem de Serviço para monitoramento, climatização, solar, TI ou operação sob medida."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/service-orders/settings/ai">
                <SparklesIcon className="h-4 w-4 text-primary" />
                IA por Voz &amp; Mobile
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/service-orders">
                <ArrowLeftIcon className="h-4 w-4" />
                Voltar para OS
              </Link>
            </Button>
          </div>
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

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <SparklesIcon className="h-4 w-4 text-primary" />
            Packs Prontos por Segmento (1 clique)
          </CardTitle>
          <CardDescription>
            Instale tipos de OS e checklists condicionais de qualquer segmento e personalize como quiser.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3 lg:grid-cols-5">
          {SEGMENT_PACK_DEFINITIONS.map((pack) => (
            <div
              key={pack.key}
              className="flex flex-col justify-between rounded-lg border bg-card p-3.5"
            >
              <div>
                <p className="text-sm font-semibold text-foreground">{pack.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">{pack.subtitle}</p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="mt-3 w-full"
                disabled={isPending}
                onClick={() => handleInstallPack(pack.key)}
              >
                Instalar pack
              </Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tipos de OS ({types.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y rounded-lg border">
              {types.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">
                  Nenhum tipo cadastrado ainda.
                </p>
              ) : (
                types.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-foreground">{t.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {serviceOrderCategoryLabels[t.category]} · SLA{" "}
                        {t.defaultSlaResponseHours}h/{t.defaultSlaResolutionHours}h ·{" "}
                        {serviceOrderBillingModeLabels[t.defaultBillingMode]}
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        startTransition(async () => {
                          await deleteServiceOrderTypeAction(t.id);
                          router.refresh();
                        })
                      }
                    >
                      <Trash2Icon className="h-4 w-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleCreateType} className="space-y-3 border-t pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Criar Tipo de OS personalizado
              </p>
              <Input
                value={typeName}
                onChange={(e) => setTypeName(e.target.value)}
                placeholder="Nome (ex.: Troca de Sensor / Revisão Preventiva)"
                required
              />
              <div className="grid gap-3 sm:grid-cols-3">
                <Select
                  value={category}
                  onValueChange={(v) => setCategory(v as ServiceOrderCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(serviceOrderCategoryLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  min={1}
                  value={slaResp}
                  onChange={(e) => setSlaResp(e.target.value)}
                  placeholder="SLA Resp (h)"
                />
                <Input
                  type="number"
                  min={1}
                  value={slaRes}
                  onChange={(e) => setSlaRes(e.target.value)}
                  placeholder="SLA Solução (h)"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  value={billingMode}
                  onValueChange={(v) => setBillingMode(v as ServiceOrderBillingMode)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(serviceOrderBillingModeLabels).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={checklistId || "none"}
                  onValueChange={(v) => setChecklistId(v === "none" ? "" : v)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Checklist padrão" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem checklist padrão</SelectItem>
                    {checklists.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={requiresQuote}
                  onChange={(e) => setRequiresQuote(e.target.checked)}
                  className="h-3.5 w-3.5 accent-primary"
                />
                <span>Iniciar OS avulsa em estágio de Orçamento (aguardando aprovação)</span>
              </label>
              <Button type="submit" size="sm" disabled={isPending} className="gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Criar tipo
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Modelos de Checklist ({checklists.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y rounded-lg border">
              {checklists.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">
                  Nenhum modelo de checklist criado ainda.
                </p>
              ) : (
                checklists.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-foreground">{c.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.itemsSchema.length} itens de verificação
                      </p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      onClick={() =>
                        startTransition(async () => {
                          await deleteChecklistTemplateAction(c.id);
                          router.refresh();
                        })
                      }
                    >
                      <Trash2Icon className="h-4 w-4" />
                    </Button>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleCreateChecklist} className="space-y-3 border-t pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Criar Checklist personalizado
              </p>
              <Input
                value={clName}
                onChange={(e) => setClName(e.target.value)}
                placeholder="Nome do checklist"
                required
              />
              <div className="space-y-1">
                <Label htmlFor="clLines" className="text-xs">
                  Itens (1 por linha — já ativa alerta automático de foto/nota ao marcar Falha)
                </Label>
                <textarea
                  id="clLines"
                  rows={5}
                  value={clLines}
                  onChange={(e) => setClLines(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  required
                />
              </div>
              <Button type="submit" size="sm" disabled={isPending} className="gap-1.5">
                <PlusIcon className="h-4 w-4" />
                Criar checklist
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
