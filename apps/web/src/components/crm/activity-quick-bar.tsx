"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  CalendarPlusIcon,
  CheckIcon,
  FileSpreadsheetIcon,
  Loader2Icon,
  MessageCircleIcon,
  MicIcon,
  PhoneIcon,
  SparklesIcon,
  SquareIcon,
} from "lucide-react";

import { completeCrmActivityAction, createCrmActivityAction } from "@/actions/crm-activities";
import { logCrmContactShortcutAction } from "@/actions/crm-events";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  buildWhatsappUrl,
  CRM_ACTIVITY_OUTCOME_LABELS,
  CRM_ACTIVITY_TYPE_LABELS,
} from "@/lib/crm-helpers";

type ActivityQuickBarProps = {
  accountId: string;
  opportunityId?: string | null;
  phone?: string | null;
  whatsappMessage?: string | null;
};

export function ActivityQuickBar({
  accountId,
  opportunityId,
  phone,
  whatsappMessage,
}: ActivityQuickBarProps) {
  const [isPending, startTransition] = useTransition();
  const [type, setType] = useState<
    "call" | "whatsapp" | "email" | "visit" | "meeting" | "task" | "note"
  >("whatsapp");
  const [status, setStatus] = useState<"pending" | "completed">("pending");
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState(() => {
    const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [outcome, setOutcome] = useState("answered");
  const [notes, setNotes] = useState("");
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Gravação de voz IA (Gemini)
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);

  const whatsappHref = buildWhatsappUrl(phone, whatsappMessage);

  function handleWhatsappClick() {
    if (!whatsappHref) return;
    window.open(whatsappHref, "_blank", "noopener,noreferrer");
    startTransition(async () => {
      await logCrmContactShortcutAction({
        accountId,
        opportunityId,
        channel: "whatsapp",
      });
      setType("whatsapp");
      setStatus("completed");
      setTitle("Mensagem enviada via WhatsApp");
      setFeedback("WhatsApp aberto! Registre abaixo o resultado real da conversa.");
    });
  }

  function handlePhoneClick() {
    if (!phone) return;
    window.location.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
    startTransition(async () => {
      await logCrmContactShortcutAction({
        accountId,
        opportunityId,
        channel: "phone",
      });
      setType("call");
      setStatus("completed");
      setTitle("Ligação realizada");
      setFeedback("Atalho de ligação aberto! Registre o resultado abaixo.");
    });
  }

  async function toggleVoiceRecording() {
    setFeedback(null);
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      startedAtRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const durationSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        setIsTranscribing(true);
        try {
          const fd = new FormData();
          fd.append("audio", blob, "crm-note.webm");
          fd.append("accountId", accountId);
          if (opportunityId) fd.append("opportunityId", opportunityId);
          fd.append("durationSeconds", String(durationSeconds));

          const resp = await fetch("/api/crm/voice-activity", {
            method: "POST",
            body: fd,
          });
          const json = (await resp.json()) as {
            success?: boolean;
            error?: string;
            data?: {
              transcript: string;
              summary: string;
              outcome: string | null;
              suggestedNextActionTitle: string | null;
              suggestedNextActionType: "call" | "whatsapp" | "email" | "visit" | "meeting" | "task";
              suggestedNextActionDaysFromNow: number | null;
            };
          };

          if (!resp.ok || !json.success || !json.data) {
            setFeedback(json.error || "Não foi possível transcrever o áudio.");
            return;
          }

          setVoiceTranscript(json.data.transcript);
          setNotes(json.data.summary);
          if (json.data.outcome) setOutcome(json.data.outcome);
          if (json.data.suggestedNextActionTitle) {
            setTitle(json.data.suggestedNextActionTitle);
            setType(json.data.suggestedNextActionType);
            setStatus("pending");
            if (typeof json.data.suggestedNextActionDaysFromNow === "number") {
              const target = new Date(
                Date.now() + Math.max(0, json.data.suggestedNextActionDaysFromNow) * 86400000,
              );
              setDueAt(target.toISOString().slice(0, 16));
            }
          } else {
            setTitle("Resumo por voz");
            setType("note");
            setStatus("completed");
          }
          setFeedback("Áudio transcrito pela IA! Revise e clique em Salvar.");
        } catch {
          setFeedback("Erro ao enviar áudio para transcrição.");
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setFeedback("Permita o uso do microfone no navegador para registrar por voz.");
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!title.trim()) {
      setFeedback("Informe um título curto para a atividade.");
      return;
    }

    startTransition(async () => {
      const res = await createCrmActivityAction({
        accountId,
        opportunityId: opportunityId ?? null,
        type,
        status,
        title: title.trim(),
        dueAt: status === "pending" && dueAt ? new Date(dueAt).toISOString() : null,
        outcome: status === "completed" ? outcome : null,
        notes: notes.trim() || null,
        aiVoiceTranscript: voiceTranscript,
      });

      if (!res.success) {
        setFeedback(res.error);
        return;
      }

      setTitle("");
      setNotes("");
      setVoiceTranscript(null);
      setFeedback(
        status === "pending" ? "Próxima ação agendada!" : "Interação registrada na linha do tempo!",
      );
    });
  }

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3.5">
      {/* Atalhos 1 clique */}
      <div className="flex flex-wrap items-center gap-2">
        {whatsappHref ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleWhatsappClick}
            className="gap-1.5 border-success/40 text-success hover:bg-success-soft"
          >
            <MessageCircleIcon className="size-3.5" aria-hidden="true" />
            Abrir WhatsApp
          </Button>
        ) : null}
        {phone ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handlePhoneClick}
            className="gap-1.5"
          >
            <PhoneIcon className="size-3.5" aria-hidden="true" />
            Ligar
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          variant={isRecording ? "destructive" : "outline"}
          onClick={toggleVoiceRecording}
          disabled={isTranscribing}
          className="gap-1.5"
        >
          {isTranscribing ? (
            <>
              <Loader2Icon className="size-3.5 animate-spin" />
              Transcrevendo IA...
            </>
          ) : isRecording ? (
            <>
              <SquareIcon className="size-3.5" />
              Parar gravação
            </>
          ) : (
            <>
              <MicIcon className="size-3.5 text-primary" />
              Ditar por Voz (IA)
            </>
          )}
        </Button>
      </div>

      <form onSubmit={handleSave} className="space-y-2.5">
        <div className="grid gap-2 sm:grid-cols-3">
          <Select
            value={status}
            onValueChange={(v) => setStatus(v as "pending" | "completed")}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Agendar próxima ação</SelectItem>
              <SelectItem value="completed">Registrar já realizado</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={type}
            onValueChange={(v) =>
              setType(
                v as "call" | "whatsapp" | "email" | "visit" | "meeting" | "task" | "note",
              )
            }
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(CRM_ACTIVITY_TYPE_LABELS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {status === "pending" ? (
            <Input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="h-8 text-xs"
            />
          ) : (
            <Select value={outcome} onValueChange={setOutcome}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CRM_ACTIVITY_OUTCOME_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        <Input
          placeholder={
            status === "pending"
              ? "Ex.: Cobrar retorno da proposta na sexta..."
              : "Ex.: Cliente pediu ajuste no parcelamento..."
          }
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="h-8 text-xs"
        />

        <textarea
          rows={2}
          placeholder="Observações comerciais (opcional — separadas de observações fiscais)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="w-full rounded-md border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            {feedback ? (
              <span className="inline-flex items-center gap-1 font-medium text-primary">
                <SparklesIcon className="size-3" />
                {feedback}
              </span>
            ) : null}
          </div>
          <Button type="submit" size="sm" disabled={isPending} className="h-8 gap-1.5 text-xs">
            <CalendarPlusIcon className="size-3.5" aria-hidden="true" />
            {isPending ? "Salvando..." : status === "pending" ? "Agendar" : "Registrar"}
          </Button>
        </div>
      </form>
    </div>
  );
}

type CompleteAndFollowUpDialogProps = {
  activity: {
    id: string;
    title: string;
    type: string;
    opportunityId?: string | null;
  } | null;
  onClose: () => void;
};

export function CompleteAndFollowUpDialog({
  activity,
  onClose,
}: CompleteAndFollowUpDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState("answered");
  const [notes, setNotes] = useState("");
  const [scheduleNext, setScheduleNext] = useState(true);
  const [nextType, setNextType] = useState<
    "call" | "whatsapp" | "email" | "visit" | "meeting" | "task"
  >("whatsapp");
  const [nextTitle, setNextTitle] = useState("Retornar contato / follow-up");
  const [nextDueAt, setNextDueAt] = useState(() => {
    const dt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });

  function setQuickOffset(days: number) {
    const dt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    dt.setHours(10, 0, 0, 0);
    setNextDueAt(dt.toISOString().slice(0, 16));
  }

  function submitCompletion(goToProposalBuilder: boolean) {
    if (!activity) return;
    startTransition(async () => {
      await completeCrmActivityAction({
        activityId: activity.id,
        outcome: goToProposalBuilder ? "proposal_requested" : outcome,
        notes: notes.trim() || null,
        nextAction:
          !goToProposalBuilder && scheduleNext && nextTitle.trim()
            ? {
                type: nextType,
                title: nextTitle.trim(),
                dueAt: new Date(nextDueAt).toISOString(),
              }
            : null,
      });
      const oppId = activity.opportunityId;
      onClose();
      if (goToProposalBuilder && oppId) {
        router.push(`/crm/proposals/new?opportunityId=${oppId}&fromVisit=1`);
      }
    });
  }

  function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    submitCompletion(false);
  }

  return (
    <Dialog open={Boolean(activity)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckIcon className="size-4 text-success" />
            Concluir &amp; Agendar Próxima
          </DialogTitle>
          <DialogDescription>{activity?.title}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-3.5">
          <div className="space-y-1">
            <Label className="text-xs">Resultado desta interação</Label>
            <Select value={outcome} onValueChange={setOutcome}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CRM_ACTIVITY_OUTCOME_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Resumo / combinado</Label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="O que ficou combinado?"
              className="w-full rounded-md border bg-background px-3 py-1.5 text-xs"
            />
          </div>

          <div className="rounded-lg border bg-accent/35 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-navy">
              <input
                type="checkbox"
                checked={scheduleNext}
                onChange={(e) => setScheduleNext(e.target.checked)}
              />
              Já agendar próximo passo (recomendado)
            </label>

            {scheduleNext ? (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 bg-card px-2 text-[11px]"
                    onClick={() => setQuickOffset(1)}
                  >
                    Amanhã
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 bg-card px-2 text-[11px]"
                    onClick={() => setQuickOffset(2)}
                  >
                    +2 dias
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 bg-card px-2 text-[11px]"
                    onClick={() => setQuickOffset(5)}
                  >
                    +5 dias
                  </Button>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    value={nextType}
                    onValueChange={(v) =>
                      setNextType(
                        v as "call" | "whatsapp" | "email" | "visit" | "meeting" | "task",
                      )
                    }
                  >
                    <SelectTrigger className="h-8 bg-card text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="call">Ligação</SelectItem>
                      <SelectItem value="visit">Visita</SelectItem>
                      <SelectItem value="meeting">Reunião</SelectItem>
                      <SelectItem value="email">E-mail</SelectItem>
                      <SelectItem value="task">Tarefa</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    type="datetime-local"
                    value={nextDueAt}
                    onChange={(e) => setNextDueAt(e.target.value)}
                    className="h-8 bg-card text-xs"
                  />
                </div>
                <Input
                  value={nextTitle}
                  onChange={(e) => setNextTitle(e.target.value)}
                  placeholder="Título da próxima ação"
                  className="h-8 bg-card text-xs"
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
              Cancelar
            </Button>
            {activity?.type === "visit" && activity.opportunityId ? (
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => submitCompletion(true)}
                className="gap-1.5"
              >
                <FileSpreadsheetIcon className="size-3.5 text-primary" />
                Concluir &amp; Montar Orçamento
              </Button>
            ) : null}
            <Button type="submit" disabled={isPending}>
              {isPending ? "Salvando..." : "Concluir"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
