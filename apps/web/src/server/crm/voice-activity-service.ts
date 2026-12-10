import "server-only";

import {
  estimateGeminiVoiceCostUsd,
  isSupportedVoiceMimeType,
  MAX_VOICE_AUDIO_BYTES,
  normalizeVoiceMimeType,
} from "@/lib/ai-voice-close";
import {
  getMonthlyAiUsageSummaryInternal,
  recordAiUsageLog,
} from "@/server/dal/ai-usage-logs";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_MONTHLY_AI_QUOTA,
  getCompanyAiSettingsInternal,
} from "@/server/dal/company-ai-settings";
import { decryptSecret } from "@/server/security/certificate-crypto";

export type CrmVoiceNoteResult = {
  transcript: string;
  summary: string;
  outcome: string | null;
  suggestedNextActionTitle: string | null;
  suggestedNextActionType: "call" | "whatsapp" | "email" | "visit" | "meeting" | "task";
  suggestedNextActionDaysFromNow: number | null;
  detectedOneTimeAmount: number | null;
  detectedMrrAmount: number | null;
};

const CRM_VOICE_SCHEMA = {
  type: "OBJECT",
  properties: {
    transcript: {
      type: "STRING",
      description: "Transcrição limpa em português do relato comercial do vendedor.",
    },
    summary: {
      type: "STRING",
      description: "Resumo objetivo e estruturado para o histórico do CRM.",
    },
    outcome: {
      type: "STRING",
      enum: [
        "answered",
        "no_answer",
        "sent",
        "interested",
        "proposal_requested",
        "rescheduled",
        "completed",
      ],
      nullable: true,
    },
    suggestedNextActionTitle: {
      type: "STRING",
      nullable: true,
      description: "Próxima atividade sugerida (ex.: Enviar proposta comercial).",
    },
    suggestedNextActionType: {
      type: "STRING",
      enum: ["call", "whatsapp", "email", "visit", "meeting", "task"],
    },
    suggestedNextActionDaysFromNow: {
      type: "INTEGER",
      nullable: true,
      description: "Daqui quantos dias agendar a próxima ação (0 = hoje, 1 = amanhã, etc.).",
    },
    detectedOneTimeAmount: {
      type: "NUMBER",
      nullable: true,
      description: "Valor avulso em reais mencionado no áudio, se houver.",
    },
    detectedMrrAmount: {
      type: "NUMBER",
      nullable: true,
      description: "Valor mensal/recorrente em reais mencionado no áudio, se houver.",
    },
  },
  required: ["transcript", "summary", "suggestedNextActionType"],
};

export async function runCrmVoiceNoteAi(input: {
  companyId: string;
  userId: string;
  accountName: string;
  opportunityTitle?: string | null;
  audioBuffer: Buffer;
  mimeType: string;
  durationSeconds?: number | null;
}): Promise<CrmVoiceNoteResult> {
  if (input.audioBuffer.length === 0) {
    throw new Error("Áudio vazio.");
  }
  if (input.audioBuffer.length > MAX_VOICE_AUDIO_BYTES) {
    throw new Error("O áudio excede o limite de 15 MB.");
  }

  const normalizedMime = normalizeVoiceMimeType(input.mimeType);
  if (!isSupportedVoiceMimeType(normalizedMime)) {
    throw new Error("Formato de áudio não suportado.");
  }

  const settings = await getCompanyAiSettingsInternal(input.companyId);
  const enabled = settings ? settings.enabled && settings.voiceCloseEnabled : true;
  if (!enabled) {
    throw new Error("A IA por voz está desativada para esta empresa.");
  }

  const billingMode = settings?.mode ?? "platform_included";
  const model = settings?.model || DEFAULT_GEMINI_MODEL;

  let apiKey = "";
  if (billingMode === "byok") {
    if (!settings?.encryptedApiKey) {
      throw new Error("Chave Gemini (BYOK) não configurada.");
    }
    apiKey = decryptSecret(settings.encryptedApiKey);
  } else {
    const monthlyLimit = settings?.monthlyIncludedQuota ?? DEFAULT_MONTHLY_AI_QUOTA;
    const usage = await getMonthlyAiUsageSummaryInternal(input.companyId);
    if (usage.platformIncludedCount >= monthlyLimit) {
      throw new Error(`Cota mensal de IA atingida (${monthlyLimit} usos/mês).`);
    }
    apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY não configurada no servidor.");
    }
  }

  const prompt = `Você é o assistente comercial do CRM Fácila.
Ouça o relato de voz do vendedor sobre o cliente "${input.accountName}"${
    input.opportunityTitle ? ` (negociação "${input.opportunityTitle}")` : ""
  } e extraia:
1. Transcrição fiel em português.
2. Resumo objetivo para o histórico comercial (sem inventar dados).
3. Resultado (outcome) mais adequado.
4. Próxima ação sugerida (título curto, tipo e quantos dias a partir de hoje).
5. Valores avulsos ou mensais (MRR) mencionados explicitamente, ou null.`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: normalizedMime,
                data: input.audioBuffer.toString("base64"),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: CRM_VOICE_SCHEMA,
      },
    }),
  });

  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    error?: { message?: string };
  };

  if (!response.ok || payload.error) {
    throw new Error(payload.error?.message || "Falha ao processar áudio na IA.");
  }

  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Resposta vazia da IA.");
  }

  const parsed = JSON.parse(rawText) as Partial<CrmVoiceNoteResult>;
  const inputTokens = payload.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = payload.usageMetadata?.candidatesTokenCount ?? 0;
  const cost = estimateGeminiVoiceCostUsd(model, inputTokens, outputTokens);

  await recordAiUsageLog({
    companyId: input.companyId,
    userId: input.userId,
    feature: "summary",
    model,
    billingMode,
    inputTokens,
    outputTokens,
    audioDurationSeconds: input.durationSeconds ?? null,
    estimatedCostUsd: cost,
    status: "success",
  });

  return {
    transcript: parsed.transcript?.trim() || "",
    summary: parsed.summary?.trim() || parsed.transcript?.trim() || "Registro por voz.",
    outcome: parsed.outcome ?? null,
    suggestedNextActionTitle: parsed.suggestedNextActionTitle?.trim() || null,
    suggestedNextActionType: parsed.suggestedNextActionType ?? "whatsapp",
    suggestedNextActionDaysFromNow:
      typeof parsed.suggestedNextActionDaysFromNow === "number"
        ? parsed.suggestedNextActionDaysFromNow
        : null,
    detectedOneTimeAmount:
      typeof parsed.detectedOneTimeAmount === "number" ? parsed.detectedOneTimeAmount : null,
    detectedMrrAmount:
      typeof parsed.detectedMrrAmount === "number" ? parsed.detectedMrrAmount : null,
  };
}
