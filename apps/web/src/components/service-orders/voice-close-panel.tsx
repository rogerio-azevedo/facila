"use client";

import type { VoiceCloseAiResult } from "@facila/shared";
import {
  CheckCircle2Icon,
  Loader2Icon,
  MicIcon,
  SparklesIcon,
  SquareIcon,
  UploadIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";
import { serviceOrderBillingModeLabels } from "@/lib/service-orders-helpers";

type VoiceClosePanelProps = {
  serviceOrderId: string;
  onApplyResult: (
    result: VoiceCloseAiResult,
    selectedItemIndexes: number[],
    includeFollowUpsAsNote: boolean,
  ) => Promise<void> | void;
};

export function VoiceClosePanel({
  serviceOrderId,
  onApplyResult,
}: VoiceClosePanelProps) {
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VoiceCloseAiResult | null>(null);
  const [selectedItems, setSelectedItems] = useState<number[]>([]);
  const [includeFollowUps, setIncludeFollowUps] = useState(true);

  async function sendAudioToAi(file: File | Blob, fileName: string, durationSeconds?: number) {
    setError(null);
    setIsProcessing(true);

    try {
      const formData = new FormData();
      formData.append("audio", file, fileName);
      if (durationSeconds !== undefined) {
        formData.append("durationSeconds", String(durationSeconds));
      }

      const response = await fetch(`/api/service-orders/${serviceOrderId}/ai-voice-close`, {
        method: "POST",
        body: formData,
      });

      const payload = (await response.json()) as VoiceCloseAiResult & { error?: string };
      if (!response.ok) {
        setError(payload.error || "Não foi possível processar o áudio com a IA.");
        return;
      }

      setResult(payload);
      setSelectedItems(payload.detectedItems.map((_, idx) => idx));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro de rede ao enviar áudio para a IA.",
      );
    } finally {
      setIsProcessing(false);
    }
  }

  async function startRecording() {
    setError(null);
    setResult(null);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError(
        "Seu navegador não permite gravação direta aqui. Você pode enviar um arquivo de áudio (.m4a, .mp3, .webm).",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      const startedAt = Date.now();
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const duration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        const ext = mime.includes("mp4") ? "m4a" : "webm";
        void sendAudioToAi(blob, `relato-os.${ext}`, duration);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setElapsedSeconds(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setError("Permissão de microfone negada. Libere o microfone ou envie um arquivo de áudio.");
    }
  }

  function stopRecording() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  function toggleItem(index: number) {
    setSelectedItems((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  }

  async function handleConfirmApply() {
    if (!result) return;
    setIsApplying(true);
    try {
      await onApplyResult(result, selectedItems, includeFollowUps);
      setResult(null);
    } finally {
      setIsApplying(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-primary/30 bg-sky/15 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-white">
            <SparklesIcon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-navy">
              Fechamento Mágico por Voz (Gemini IA)
            </p>
            <p className="text-xs text-muted-foreground">
              Fale o que foi feito, peças trocadas e seriais — a IA preenche o laudo, resumo do cliente e itens em segundos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isRecording ? (
            <Button
              type="button"
              size="sm"
              disabled={isProcessing}
              onClick={startRecording}
              className="gap-1.5"
            >
              {isProcessing ? (
                <>
                  <Loader2Icon className="h-4 w-4 animate-spin" />
                  Analisando áudio...
                </>
              ) : (
                <>
                  <MicIcon className="h-4 w-4" />
                  Gravar relato por voz
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={stopRecording}
              className="gap-1.5"
            >
              <SquareIcon className="h-3.5 w-3.5 fill-current" />
              Parar ({elapsedSeconds}s)
            </Button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void sendAudioToAi(file, file.name);
              }
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isRecording || isProcessing}
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5"
          >
            <UploadIcon className="h-3.5 w-3.5" />
            Enviar áudio
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
          {error}
        </div>
      ) : null}

      {result ? (
        <div className="space-y-3 rounded-lg border border-border bg-card p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <span className="font-semibold text-navy">
              Prévia gerada pela IA — revise e clique em Aplicar
            </span>
            <span className="inline-flex rounded border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {result.meta.model} • US$ {result.meta.estimatedCostUsd.toFixed(5)}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded bg-muted/30 p-2.5">
              <p className="font-semibold text-navy">Laudo Técnico</p>
              <p className="mt-1 whitespace-pre-line text-foreground">
                {result.technicalReport}
              </p>
            </div>
            <div className="rounded bg-muted/30 p-2.5">
              <p className="font-semibold text-primary">Resumo para o Cliente</p>
              <p className="mt-1 whitespace-pre-line text-foreground">
                {result.customerSummary}
              </p>
            </div>
          </div>

          {result.detectedItems.length > 0 ? (
            <div className="space-y-1.5">
              <p className="font-semibold text-navy">
                Peças e Serviços identificados no áudio ({result.detectedItems.length})
              </p>
              <div className="space-y-1">
                {result.detectedItems.map((item, idx) => (
                  <label
                    key={`${item.description}-${idx}`}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded border border-border px-2.5 py-1.5 hover:bg-muted/30"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={selectedItems.includes(idx)}
                        onChange={() => toggleItem(idx)}
                        className="h-3.5 w-3.5 accent-primary"
                      />
                      <div>
                        <span className="font-medium text-foreground">
                          {item.description} ({item.quantity} {item.unit})
                        </span>
                        <span className="ml-1.5 text-muted-foreground">
                          • {serviceOrderBillingModeLabels[item.billingMode]}
                        </span>
                        {item.serialNumbers.length > 0 ? (
                          <span className="ml-1.5 font-mono text-primary">
                            S/N: {item.serialNumbers.join(", ")}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span className="font-semibold text-navy">
                      {item.unitPrice > 0
                        ? formatCurrency(item.unitPrice * item.quantity)
                        : "Sob consulta"}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {result.followUpOpportunities.length > 0 ? (
            <div className="rounded border border-primary/25 bg-sky/15 p-2.5">
              <label className="flex cursor-pointer items-center gap-2 font-semibold text-navy">
                <input
                  type="checkbox"
                  checked={includeFollowUps}
                  onChange={(e) => setIncludeFollowUps(e.target.checked)}
                  className="h-3.5 w-3.5 accent-primary"
                />
                Registrar oportunidade comercial na timeline interna:
              </label>
              <ul className="mt-1 list-disc pl-6 text-muted-foreground">
                {result.followUpOpportunities.map((op, i) => (
                  <li key={`${op.title}-${i}`}>
                    <strong className="text-foreground">{op.title}</strong>
                    {op.notes ? ` — ${op.notes}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isApplying}
              onClick={() => setResult(null)}
            >
              Descartar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isApplying}
              onClick={handleConfirmApply}
              className="gap-1.5"
            >
              <CheckCircle2Icon className="h-4 w-4" />
              {isApplying ? "Aplicando na OS..." : "Aplicar na OS"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
