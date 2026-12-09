"use client";

import {
  ArrowLeftIcon,
  CalendarClockIcon,
  ExternalLinkIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createContractServicePlanAction,
  deleteContractServicePlanAction,
  runDuePreventivePlansNowAction,
  toggleContractServicePlanAction,
} from "@/actions/contract-service-plans";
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
import {
  PREVENTIVE_FREQUENCY_LABELS,
  type PreventiveFrequency,
} from "@/lib/preventive-schedule";

type Props = {
  plans: Array<{
    id: string;
    name: string;
    contractId: string;
    contractName: string;
    clientName: string;
    typeName: string | null;
    technicianName: string | null;
    frequency: PreventiveFrequency;
    dayOfMonth: number;
    leadDays: number;
    nextRunDate: string;
    lastRunDate: string | null;
    lastGeneratedOrderId: string | null;
    active: boolean;
    notes: string | null;
  }>;
  contracts: Array<{ id: string; name: string; clientName: string }>;
  types: Array<{ id: string; name: string }>;
  checklists: Array<{ id: string; name: string }>;
  technicians: Array<{ userId: string; name: string }>;
};

function formatYmdBr(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

export function PreventivePlansWorkspace({
  plans,
  contracts,
  types,
  checklists,
  technicians,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  const [contractId, setContractId] = useState(contracts[0]?.id ?? "");
  const [name, setName] = useState("Manutenção Preventiva Periódica");
  const [frequency, setFrequency] = useState<PreventiveFrequency>("monthly");
  const [dayOfMonth, setDayOfMonth] = useState("10");
  const [leadDays, setLeadDays] = useState("5");
  const [nextRunDate, setNextRunDate] = useState(() =>
    new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
  );
  const [typeId, setTypeId] = useState("");
  const [checklistTemplateId, setChecklistTemplateId] = useState("");
  const [defaultTechnicianId, setDefaultTechnicianId] = useState("");
  const [notes, setNotes] = useState("");

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createContractServicePlanAction({
        contractId,
        name,
        frequency,
        dayOfMonth: Number(dayOfMonth || 10),
        leadDays: Number(leadDays || 5),
        nextRunDate,
        typeId: typeId || null,
        checklistTemplateId: checklistTemplateId || null,
        defaultTechnicianId: defaultTechnicianId || null,
        notes: notes.trim() || null,
      });

      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: res.message ?? "Plano criado!" });
        setNotes("");
        router.refresh();
      }
    });
  }

  function handleRunNow() {
    setFeedback(null);
    startTransition(async () => {
      const res = await runDuePreventivePlansNowAction();
      if (res.error) {
        setFeedback({ kind: "error", text: res.error });
      } else {
        setFeedback({ kind: "success", text: res.message ?? "Rotina concluída." });
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Preventivas Recorrentes"
        description="Geração automática de Ordens de Serviço preventivas a partir dos contratos ativos (cron diário às 06h BRT ou sob demanda)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={isPending}
              onClick={handleRunNow}
              className="gap-1.5"
            >
              <RefreshCwIcon className="h-4 w-4" />
              Gerar Preventivas Vencidas Agora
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

      {/* Novo Plano Preventivo */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <PlusIcon className="h-4 w-4 text-primary" />
            Novo Plano de Manutenção Preventiva
          </CardTitle>
          <CardDescription>
            O motor cria a OS automaticamente com antecedência configurável, já anexando checklist e técnico padrão.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5 md:col-span-2">
              <Label>Contrato ativo *</Label>
              <Select value={contractId} onValueChange={setContractId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um contrato ativo" />
                </SelectTrigger>
                <SelectContent>
                  {contracts.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.clientName} — {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="planName">Título da Preventiva *</Label>
              <Input
                id="planName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Frequência</Label>
              <Select
                value={frequency}
                onValueChange={(v) => setFrequency(v as PreventiveFrequency)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PREVENTIVE_FREQUENCY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="dayOfMonth">Dia fixo (1–28)</Label>
                <Input
                  id="dayOfMonth"
                  type="number"
                  min={1}
                  max={28}
                  value={dayOfMonth}
                  onChange={(e) => setDayOfMonth(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="leadDays">Antecedência (dias)</Label>
                <Input
                  id="leadDays"
                  type="number"
                  min={0}
                  max={30}
                  value={leadDays}
                  onChange={(e) => setLeadDays(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nextRunDate">Próxima execução *</Label>
              <Input
                id="nextRunDate"
                type="date"
                value={nextRunDate}
                onChange={(e) => setNextRunDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Tipo de OS</Label>
              <Select value={typeId || "__none__"} onValueChange={(v) => setTypeId(v === "__none__" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Opcional" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sem tipo específico</SelectItem>
                  {types.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Checklist automático</Label>
              <Select
                value={checklistTemplateId || "__none__"}
                onValueChange={(v) => setChecklistTemplateId(v === "__none__" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Herdar do Tipo de OS" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Herdar do Tipo de OS</SelectItem>
                  {checklists.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Técnico padrão</Label>
              <Select
                value={defaultTechnicianId || "__none__"}
                onValueChange={(v) => setDefaultTechnicianId(v === "__none__" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Deixar em fila aberta" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Deixar em fila aberta</SelectItem>
                  {technicians.map((t) => (
                    <SelectItem key={t.userId} value={t.userId}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="planNotes">Instruções padrão para o técnico (opcional)</Label>
              <Input
                id="planNotes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Testar bateria da central, limpar lentes das câmeras externas e validar disparo na central."
              />
            </div>

            <div className="flex items-end">
              <Button
                type="submit"
                disabled={isPending || !contractId}
                className="w-full"
              >
                Salvar Plano Preventivo
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Planos Cadastrados */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClockIcon className="h-4 w-4 text-primary" />
            Agenda de Preventivas ({plans.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {plans.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum plano preventivo cadastrado ainda. Cadastre acima para automatizar manutenções mensais ou trimestrais dos seus contratos.
            </p>
          ) : (
            <div className="divide-y divide-border rounded-lg border">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-navy">{plan.name}</span>
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
                        {PREVENTIVE_FREQUENCY_LABELS[plan.frequency]}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          plan.active
                            ? "bg-success-soft text-success"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {plan.active ? "Ativo" : "Pausado"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <strong className="text-foreground">{plan.clientName}</strong> •{" "}
                      {plan.contractName}
                      {plan.technicianName ? ` • Técnico: ${plan.technicianName}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Próxima preventiva:{" "}
                      <strong className="text-primary">
                        {formatYmdBr(plan.nextRunDate)}
                      </strong>{" "}
                      (gera {plan.leadDays}d antes)
                      {plan.lastRunDate
                        ? ` • Última gerada: ${formatYmdBr(plan.lastRunDate)}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {plan.lastGeneratedOrderId ? (
                      <Button variant="outline" size="sm" asChild className="gap-1 text-xs">
                        <Link href={`/service-orders/${plan.lastGeneratedOrderId}`}>
                          <ExternalLinkIcon className="h-3.5 w-3.5" />
                          Última OS
                        </Link>
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      title={plan.active ? "Pausar plano" : "Reativar plano"}
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          await toggleContractServicePlanAction(plan.id, !plan.active);
                          router.refresh();
                        })
                      }
                    >
                      {plan.active ? (
                        <PauseIcon className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <PlayIcon className="h-4 w-4 text-primary" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Excluir plano"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          await deleteContractServicePlanAction(plan.id);
                          router.refresh();
                        })
                      }
                    >
                      <Trash2Icon className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
