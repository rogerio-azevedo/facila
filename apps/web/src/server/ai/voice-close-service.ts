import "server-only";

import type { VoiceCloseAiResult } from "@facila/shared";

import {
  estimateGeminiVoiceCostUsd,
  isSupportedVoiceMimeType,
  MAX_VOICE_AUDIO_BYTES,
  normalizeVoiceMimeType,
  parseAndEnrichVoiceClosePayload,
  type CatalogMatchEntry,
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
import { listActiveProductsPublicForCompanyInternal } from "@/server/dal/products";
import { listActiveServicesPublicForCompanyInternal } from "@/server/dal/service-catalog";
import { listServiceOrderChecklists } from "@/server/dal/service-order-checklists";
import { getServiceOrderTypeByIdInternal } from "@/server/dal/service-order-types";
import {
  getServiceOrderForActorInternal,
  type ServiceOrderActorScope,
} from "@/server/dal/service-orders";
import { decryptSecret } from "@/server/security/certificate-crypto";

export class VoiceCloseServiceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "voice_close_error") {
    super(message);
    this.name = "VoiceCloseServiceError";
    this.status = status;
    this.code = code;
  }
}

type GeminiApiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: {
    message?: string;
    code?: number;
  };
};

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    transcript: {
      type: "STRING",
      description: "Transcrição fiel e limpa em português do relato do técnico.",
    },
    technicalReport: {
      type: "STRING",
      description:
        "Laudo técnico objetivo e profissional em português (causa encontrada, ações executadas, testes realizados).",
    },
    customerSummary: {
      type: "STRING",
      description:
        "Resumo claro, cordial e sem jargão excessivo para aparecer no Link Mágico e PDF do cliente.",
    },
    suggestedLaborMinutes: {
      type: "INTEGER",
      nullable: true,
      description: "Tempo de atendimento em minutos mencionado no áudio, se houver.",
    },
    detectedItems: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          itemKind: { type: "STRING", enum: ["product", "service"] },
          description: { type: "STRING" },
          catalogCodeOrName: { type: "STRING", nullable: true },
          quantity: { type: "NUMBER" },
          unit: { type: "STRING" },
          serialNumbers: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          billingMode: {
            type: "STRING",
            enum: [
              "included_in_contract",
              "comodato",
              "warranty",
              "billable_now",
              "billable_next_cycle",
            ],
            nullable: true,
          },
          confidence: { type: "STRING", enum: ["high", "medium", "low"] },
        },
        required: ["itemKind", "description", "quantity", "unit", "serialNumbers"],
      },
    },
    checklistSuggestions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          label: { type: "STRING" },
          status: { type: "STRING", enum: ["ok", "fail", "na"] },
          note: { type: "STRING", nullable: true },
        },
        required: ["label", "status"],
      },
    },
    followUpOpportunities: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          notes: { type: "STRING" },
          estimatedValue: { type: "NUMBER", nullable: true },
        },
        required: ["title", "notes"],
      },
    },
  },
  required: [
    "transcript",
    "technicalReport",
    "customerSummary",
    "detectedItems",
    "checklistSuggestions",
    "followUpOpportunities",
  ],
} as const;

export async function runVoiceCloseForServiceOrder(params: {
  actor: ServiceOrderActorScope;
  serviceOrderId: string;
  audioBuffer: Buffer;
  mimeType: string;
  durationSeconds?: number | null;
}): Promise<VoiceCloseAiResult> {
  if (!params.audioBuffer || params.audioBuffer.length === 0) {
    throw new VoiceCloseServiceError("O áudio enviado está vazio.", 400, "empty_audio");
  }
  if (params.audioBuffer.length > MAX_VOICE_AUDIO_BYTES) {
    throw new VoiceCloseServiceError(
      "Áudio excede o limite de 10 MB (~3 minutos). Grave um relato mais objetivo.",
      400,
      "audio_too_large",
    );
  }
  if (!isSupportedVoiceMimeType(params.mimeType)) {
    throw new VoiceCloseServiceError(
      `Formato de áudio não suportado (${params.mimeType}). Use WebM, M4A, MP4, MP3, OGG ou WAV.`,
      400,
      "unsupported_mime",
    );
  }

  const order = await getServiceOrderForActorInternal(params.serviceOrderId, params.actor);
  if (!order) {
    throw new VoiceCloseServiceError(
      "Ordem de serviço não encontrada ou sem permissão.",
      404,
      "order_not_found",
    );
  }

  const [settings, monthlyUsage, osType, checklists, products, services] =
    await Promise.all([
      getCompanyAiSettingsInternal(params.actor.companyId),
      getMonthlyAiUsageSummaryInternal(params.actor.companyId),
      order.typeId
        ? getServiceOrderTypeByIdInternal(order.typeId, params.actor.companyId)
        : Promise.resolve(undefined),
      listServiceOrderChecklists(order.id, params.actor.companyId),
      listActiveProductsPublicForCompanyInternal(params.actor.companyId),
      listActiveServicesPublicForCompanyInternal(params.actor.companyId),
    ]);

  const enabled = settings?.enabled ?? true;
  const voiceCloseEnabled = settings?.voiceCloseEnabled ?? true;
  const billingMode = settings?.mode ?? "platform_included";
  const model = settings?.model || DEFAULT_GEMINI_MODEL;
  const monthlyLimit =
    billingMode === "platform_included"
      ? (settings?.monthlyIncludedQuota ?? DEFAULT_MONTHLY_AI_QUOTA)
      : null;

  if (!enabled || !voiceCloseEnabled) {
    throw new VoiceCloseServiceError(
      "O fechamento de OS por voz está desativado nas configurações de IA da empresa.",
      403,
      "ai_disabled",
    );
  }

  if (
    billingMode === "platform_included" &&
    monthlyLimit !== null &&
    monthlyUsage.platformIncludedCount >= monthlyLimit
  ) {
    await recordAiUsageLog({
      companyId: params.actor.companyId,
      userId: params.actor.userId,
      serviceOrderId: order.id,
      feature: "voice_close",
      billingMode,
      model,
      audioDurationSeconds: params.durationSeconds ?? null,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      status: "quota_exceeded",
      errorMessage: "Cota mensal incluída atingida.",
    });

    throw new VoiceCloseServiceError(
      `Cota mensal incluída atingida (${monthlyUsage.platformIncludedCount}/${monthlyLimit} usos). Configure uma chave própria Google Gemini (BYOK) em Configurações > IA para uso ilimitado.`,
      429,
      "quota_exceeded",
    );
  }

  let apiKey = "";
  if (billingMode === "byok") {
    if (!settings?.encryptedApiKey) {
      throw new VoiceCloseServiceError(
        "Modo BYOK ativo, mas nenhuma chave Google Gemini está salva nas configurações.",
        400,
        "byok_missing_key",
      );
    }
    apiKey = decryptSecret(settings.encryptedApiKey);
  } else {
    apiKey = process.env.GEMINI_API_KEY?.trim() || "";
    if (!apiKey) {
      throw new VoiceCloseServiceError(
        "GEMINI_API_KEY não configurada no servidor. Configure GEMINI_API_KEY no ambiente ou conecte a chave própria da empresa (BYOK) em Configurações de IA.",
        503,
        "platform_key_unconfigured",
      );
    }
  }

  const catalogEntries: CatalogMatchEntry[] = [
    ...products.slice(0, 120).map((p) => ({
      id: p.id,
      kind: "product" as const,
      code: p.sku,
      name: p.name,
      unit: p.unit,
      unitPrice: Number(p.unitPrice),
    })),
    ...services.slice(0, 80).map((s) => ({
      id: s.id,
      kind: "service" as const,
      code: s.code,
      name: s.name,
      unit: s.unit,
      unitPrice: Number(s.unitPrice),
    })),
  ];

  const catalogLines = catalogEntries
    .map(
      (c) =>
        `- [${c.kind === "product" ? "PROD" : "SERV"}] ${c.code ? `(${c.code}) ` : ""}${c.name} [${c.unit}]`,
    )
    .join("\n");

  const checklistLines = checklists
    .flatMap((c) => c.items.map((item) => `- ${item.label} (atual: ${item.status})`))
    .slice(0, 40)
    .join("\n");

  const prompt = [
    "Você é o assistente técnico especialista do ERP Facila para fechamento de Ordens de Serviço em campo.",
    "Ouça o áudio do técnico em português do Brasil e devolva ESTRITAMENTE o JSON solicitado.",
    "Regras críticas:",
    "1. Nunca invente peças, seriais ou valores que o técnico não falou.",
    "2. Se o técnico mencionar uma peça/equipamento/serviço presente no catálogo abaixo, use exatamente o código ou nome do catálogo em catalogCodeOrName.",
    "3. Capture números de série, MAC ou IMEI ditados em serialNumbers.",
    "4. Se o técnico relatar que o cliente pediu outro orçamento, câmera extra, manutenção futura ou troca pendente, registre em followUpOpportunities.",
    "5. Se o técnico comentar que checou/testou itens do checklist abaixo, devolva em checklistSuggestions com status ok/fail/na.",
    "6. Em customerSummary, escreva em linguagem clara, profissional e tranquilizadora voltada ao cliente final (sem gírias ou notas internas).",
    "",
    `CONTEXTO DA OS:`,
    `- Código: ${order.code}`,
    `- Título: ${order.title}`,
    `- Tipo: ${osType?.name ?? "Atendimento Técnico"}`,
    `- Modalidade padrão de faturamento: ${osType?.defaultBillingMode ?? "billable_now"}`,
    order.description ? `- Relato inicial: ${order.description}` : "",
    checklistLines ? `\nITENS DE CHECKLIST DA OS:\n${checklistLines}` : "",
    catalogLines ? `\nCATÁLOGO ATIVO DA EMPRESA (peças e serviços):\n${catalogLines}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const normalizedMime = normalizeVoiceMimeType(params.mimeType);

  let rawBody: GeminiApiResponse;
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: normalizedMime,
                    data: params.audioBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
            responseSchema: GEMINI_RESPONSE_SCHEMA,
          },
        }),
        signal: AbortSignal.timeout(45_000),
      },
    );

    rawBody = (await response.json()) as GeminiApiResponse;

    if (!response.ok) {
      const apiMsg = rawBody.error?.message || `Erro HTTP ${response.status} no Google Gemini.`;
      throw new Error(apiMsg);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Falha ao chamar Google Gemini.";
    await recordAiUsageLog({
      companyId: params.actor.companyId,
      userId: params.actor.userId,
      serviceOrderId: order.id,
      feature: "voice_close",
      billingMode,
      model,
      audioDurationSeconds: params.durationSeconds ?? null,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      status: "error",
      errorMessage: msg.slice(0, 500),
    });

    throw new VoiceCloseServiceError(
      `Não foi possível processar o áudio com a IA: ${msg}`,
      502,
      "gemini_upstream_error",
    );
  }

  const rawText = rawBody.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();

  if (!rawText) {
    throw new VoiceCloseServiceError(
      "A IA não conseguiu identificar fala no áudio. Tente falar mais próximo ao microfone.",
      422,
      "empty_ai_response",
    );
  }

  const inputTokens = rawBody.usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = rawBody.usageMetadata?.candidatesTokenCount ?? 0;
  const estimatedCostUsd = estimateGeminiVoiceCostUsd(model, inputTokens, outputTokens);

  const structured = parseAndEnrichVoiceClosePayload(rawText, {
    catalog: catalogEntries,
    defaultBillingMode: osType?.defaultBillingMode ?? "billable_now",
  });

  await recordAiUsageLog({
    companyId: params.actor.companyId,
    userId: params.actor.userId,
    serviceOrderId: order.id,
    feature: "voice_close",
    billingMode,
    model,
    audioDurationSeconds: params.durationSeconds ?? null,
    inputTokens,
    outputTokens,
    estimatedCostUsd,
    status: "success",
  });

  const nextUsedThisMonth =
    billingMode === "platform_included"
      ? monthlyUsage.platformIncludedCount + 1
      : monthlyUsage.byokCount + 1;

  return {
    ...structured,
    meta: {
      model,
      billingMode,
      inputTokens,
      outputTokens,
      estimatedCostUsd,
      usedThisMonth: nextUsedThisMonth,
      monthlyLimit,
    },
  };
}
