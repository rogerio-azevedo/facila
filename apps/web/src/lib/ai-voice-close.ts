import {
  SERVICE_ORDER_BILLING_MODES,
  type ServiceOrderBillingMode,
  type VoiceCloseAiResult,
  type VoiceCloseDetectedItem,
} from "@facila/shared";
import { z } from "zod";

export const MAX_VOICE_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB (~180s AAC/WebM)
export const MAX_VOICE_DURATION_SECONDS = 180;

export const ALLOWED_VOICE_AUDIO_MIMES = [
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-wav",
] as const;

export function normalizeVoiceMimeType(rawMime: string | null | undefined): string {
  const clean = (rawMime ?? "").split(";")[0]?.trim().toLowerCase() || "audio/webm";
  if (clean === "audio/x-m4a" || clean === "audio/m4a") return "audio/mp4";
  if (clean === "audio/mp3") return "audio/mpeg";
  if (clean === "audio/x-wav") return "audio/wav";
  return clean;
}

export function isSupportedVoiceMimeType(rawMime: string | null | undefined): boolean {
  const base = (rawMime ?? "").split(";")[0]?.trim().toLowerCase() || "";
  return (ALLOWED_VOICE_AUDIO_MIMES as readonly string[]).includes(base);
}

/**
 * Estima custo em USD para modelos Gemini 2.5 (entrada multimodal de áudio + saída JSON).
 */
export function estimateGeminiVoiceCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const isFullFlash = model.includes("2.5-flash") && !model.includes("lite");
  const inputRatePerMillion = isFullFlash ? 1.0 : 0.3;
  const outputRatePerMillion = isFullFlash ? 2.5 : 0.4;

  const cost =
    (Math.max(0, inputTokens) / 1_000_000) * inputRatePerMillion +
    (Math.max(0, outputTokens) / 1_000_000) * outputRatePerMillion;

  return Number(cost.toFixed(6));
}

const rawGeminiVoiceSchema = z.object({
  transcript: z.string().default(""),
  technicalReport: z.string().default(""),
  customerSummary: z.string().default(""),
  suggestedLaborMinutes: z.number().int().min(1).max(2400).nullable().optional().default(null),
  detectedItems: z
    .array(
      z.object({
        itemKind: z.enum(["product", "service"]).default("product"),
        description: z.string().min(1),
        catalogCodeOrName: z.string().nullable().optional(),
        quantity: z.number().positive().default(1),
        unit: z.string().default("UN"),
        serialNumbers: z.array(z.string()).optional().default([]),
        billingMode: z.enum(SERVICE_ORDER_BILLING_MODES).optional(),
        confidence: z.enum(["high", "medium", "low"]).optional().default("medium"),
      }),
    )
    .optional()
    .default([]),
  checklistSuggestions: z
    .array(
      z.object({
        label: z.string().min(1),
        status: z.enum(["ok", "fail", "na"]).default("ok"),
        note: z.string().nullable().optional().default(null),
      }),
    )
    .optional()
    .default([]),
  followUpOpportunities: z
    .array(
      z.object({
        title: z.string().min(1),
        notes: z.string().default(""),
        estimatedValue: z.number().min(0).nullable().optional().default(null),
      }),
    )
    .optional()
    .default([]),
});

export type CatalogMatchEntry = {
  id: string;
  kind: "product" | "service";
  code: string | null;
  name: string;
  unit: string;
  unitPrice: number;
};

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchCatalogItem(
  query: string,
  preferredKind: "product" | "service",
  catalog: CatalogMatchEntry[],
): CatalogMatchEntry | null {
  const norm = normalizeSearch(query);
  if (!norm) return null;

  // 1. Código exato (SKU ou código de serviço)
  const exactCode = catalog.find(
    (entry) => entry.code && normalizeSearch(entry.code) === norm,
  );
  if (exactCode) return exactCode;

  // 2. Nome exato ou substring forte no mesmo tipo
  const sameKind = catalog.filter((entry) => entry.kind === preferredKind);
  const exactName = sameKind.find((entry) => normalizeSearch(entry.name) === norm);
  if (exactName) return exactName;

  const partialName = sameKind.find((entry) => {
    const entryNorm = normalizeSearch(entry.name);
    return entryNorm.includes(norm) || norm.includes(entryNorm);
  });
  if (partialName) return partialName;

  // 3. Fallback por tokens em comum (>= 2 palavras relevantes)
  const queryWords = norm.split(/\s+/).filter((w) => w.length >= 3);
  if (queryWords.length === 0) return null;

  let best: { entry: CatalogMatchEntry; score: number } | null = null;
  for (const entry of catalog) {
    const target = `${normalizeSearch(entry.name)} ${normalizeSearch(entry.code ?? "")}`;
    const hits = queryWords.filter((w) => target.includes(w)).length;
    const score = hits / queryWords.length;
    if (hits >= 1 && score >= 0.5 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }

  return best?.entry ?? null;
}

export function parseAndEnrichVoiceClosePayload(
  rawJsonText: string,
  options: {
    catalog: CatalogMatchEntry[];
    defaultBillingMode: ServiceOrderBillingMode;
  },
): Omit<VoiceCloseAiResult, "meta"> {
  const cleaned = rawJsonText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(cleaned);
  } catch {
    throw new Error("A IA retornou um formato inesperado. Tente gravar novamente com mais clareza.");
  }

  const parsed = rawGeminiVoiceSchema.safeParse(parsedRaw);
  if (!parsed.success) {
    throw new Error("Não foi possível estruturar o áudio em laudo. Tente novamente.");
  }

  const data = parsed.data;
  const detectedItems: VoiceCloseDetectedItem[] = data.detectedItems.map((item) => {
    const matched =
      matchCatalogItem(item.catalogCodeOrName || item.description, item.itemKind, options.catalog) ??
      matchCatalogItem(item.description, item.itemKind, options.catalog);

    return {
      itemKind: matched?.kind ?? item.itemKind,
      description: matched?.name ?? item.description,
      matchedCatalogId: matched?.id ?? null,
      matchedCatalogCode: matched?.code ?? null,
      quantity: item.quantity,
      unit: matched?.unit ?? item.unit,
      unitPrice: matched?.unitPrice ?? 0,
      serialNumbers: item.serialNumbers
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
      billingMode: item.billingMode ?? options.defaultBillingMode,
      confidence: matched ? "high" : item.confidence,
    };
  });

  return {
    transcript: data.transcript.trim(),
    technicalReport: data.technicalReport.trim() || data.transcript.trim(),
    customerSummary:
      data.customerSummary.trim() ||
      data.technicalReport.trim() ||
      "Atendimento técnico concluído e verificado no local.",
    detectedItems,
    checklistSuggestions: data.checklistSuggestions.map((s) => ({
      label: s.label.trim(),
      status: s.status,
      note: s.note?.trim() || null,
    })),
    followUpOpportunities: data.followUpOpportunities.map((op) => ({
      title: op.title.trim(),
      notes: op.notes.trim(),
      estimatedValue: op.estimatedValue ?? null,
    })),
    suggestedLaborMinutes: data.suggestedLaborMinutes ?? null,
  };
}
