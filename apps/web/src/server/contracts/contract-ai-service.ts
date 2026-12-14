import "server-only";

import { z } from "zod";

import { aiSectionsToTiptapNodes, type AiContractSection } from "@/lib/contract-ai-helpers";
import { CONTRACT_VARIABLE_CATALOG } from "@/lib/contract-variables";
import {
  getMonthlyAiUsageSummaryInternal,
  recordAiUsageLog,
} from "@/server/dal/ai-usage-logs";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_MONTHLY_AI_QUOTA,
  getCompanyAiSettingsInternal,
} from "@/server/dal/company-ai-settings";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import type { TemplateCustomFieldDef } from "@/server/db/schema/contract-templates";
import { can } from "@/server/policies";
import { decryptSecret } from "@/server/security/certificate-crypto";

export const contractAiAssistRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("draft_clause"),
    prompt: z
      .string()
      .trim()
      .min(8, "Descreva em pelo menos 8 caracteres a cláusula que deseja gerar.")
      .max(2000),
    category: z.string().trim().max(60).optional(),
  }),
  z.object({
    mode: z.literal("import_to_template"),
    sourceText: z
      .string()
      .trim()
      .min(40, "Cole o texto do contrato (pelo menos 40 caracteres).")
      .max(30_000, "Texto muito extenso (máximo 30.000 caracteres)."),
    category: z.string().trim().max(60).optional(),
  }),
]);

export type ContractAiAssistRequest = z.infer<typeof contractAiAssistRequestSchema>;

type GeminiApiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: { message?: string; code?: number };
};

const CONTRACT_AI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    suggestedTitle: {
      type: "STRING",
      nullable: true,
      description: "Nome sugerido para o modelo quando importado de um contrato antigo.",
    },
    summaryNotes: {
      type: "STRING",
      description:
        "Resumo breve das variáveis mapeadas ou das proteções jurídicas incluídas (em português).",
    },
    sections: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          heading: { type: "STRING", nullable: true },
          headingLevel: { type: "INTEGER", nullable: true },
          paragraphs: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
        },
        required: ["paragraphs"],
      },
    },
    suggestedCustomFields: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          key: { type: "STRING" },
          label: { type: "STRING" },
          type: { type: "STRING", enum: ["text", "textarea", "number", "currency", "date"] },
          required: { type: "BOOLEAN" },
        },
        required: ["key", "label", "type"],
      },
    },
  },
  required: ["summaryNotes", "sections", "suggestedCustomFields"],
} as const;

export type ContractAiAssistResult = {
  suggestedTitle: string | null;
  summaryNotes: string;
  tiptapNodes: Array<Record<string, unknown>>;
  suggestedCustomFields: TemplateCustomFieldDef[];
  modelUsed: string;
};

function sanitizeCustomFields(raw: unknown): TemplateCustomFieldDef[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TemplateCustomFieldDef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawKey = String(rec.key ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/^custom\./, "")
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 50);
    const label = String(rec.label ?? "").trim().slice(0, 120);
    if (!rawKey || !label || seen.has(rawKey)) continue;
    seen.add(rawKey);
    const t = String(rec.type ?? "text");
    const safeType =
      t === "textarea" || t === "number" || t === "currency" || t === "date" ? t : "text";
    out.push({
      key: rawKey,
      label,
      type: safeType,
      required: Boolean(rec.required),
    });
  }
  return out.slice(0, 15);
}

/**
 * Assistente de IA para Modelos de Contratos (reaproveita `company_ai_settings` / Google Gemini
 * já configurado no Fácila ERP, respeitando cota mensal e modo BYOK).
 */
export async function runContractTemplateAiAssistService(
  ctx: CompanyContext,
  input: ContractAiAssistRequest,
): Promise<{ success: true; data: ContractAiAssistResult } | { success: false; error: string }> {
  if (!can(ctx, "contract-templates:manage")) {
    throw new ForbiddenError();
  }

  const [settings, monthlyUsage] = await Promise.all([
    getCompanyAiSettingsInternal(ctx.companyId),
    getMonthlyAiUsageSummaryInternal(ctx.companyId),
  ]);

  const enabled = settings?.enabled ?? true;
  if (!enabled) {
    return {
      success: false,
      error: "A inteligência artificial está desativada nas configurações da empresa.",
    };
  }

  const billingMode = settings?.mode ?? "platform_included";
  const model = settings?.model || DEFAULT_GEMINI_MODEL;
  const monthlyLimit =
    billingMode === "platform_included"
      ? (settings?.monthlyIncludedQuota ?? DEFAULT_MONTHLY_AI_QUOTA)
      : null;

  if (
    billingMode === "platform_included" &&
    monthlyLimit !== null &&
    monthlyUsage.platformIncludedCount >= monthlyLimit
  ) {
    await recordAiUsageLog({
      companyId: ctx.companyId,
      userId: ctx.userId,
      feature: "summary",
      billingMode,
      model,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      status: "quota_exceeded",
      errorMessage: "Cota mensal de IA atingida no assistente de contratos.",
    });
    return {
      success: false,
      error: `Cota mensal de IA atingida (${monthlyUsage.platformIncludedCount}/${monthlyLimit}). Configure sua chave própria Gemini (BYOK) em Configurações de IA.`,
    };
  }

  let apiKey = "";
  if (billingMode === "byok") {
    if (!settings?.encryptedApiKey) {
      return {
        success: false,
        error: "Modo BYOK ativo, mas nenhuma chave Google Gemini está configurada.",
      };
    }
    apiKey = decryptSecret(settings.encryptedApiKey);
  } else {
    apiKey = process.env.GEMINI_API_KEY?.trim() || "";
    if (!apiKey) {
      return {
        success: false,
        error:
          "GEMINI_API_KEY não configurada no servidor. Configure GEMINI_API_KEY no ambiente ou conecte uma chave própria (BYOK) em Configurações de IA.",
      };
    }
  }

  const catalogLines = CONTRACT_VARIABLE_CATALOG.map(
    (v) => `- {{${v.key}}}: ${v.label} (${v.description})`,
  ).join("\n");

  const systemInstruction = [
    "Você é um especialista jurídico-tecnológico brasileiro especializado em contratos empresariais e no ERP Fácila.",
    "Responda SEMPRE em português do Brasil claro, objetivo, formal e juridicamente bem estruturado.",
    "Sempre que mencionar dados da contratada, do cliente, do contrato, valores, datas, equipamentos ou assinaturas, utilize EXATAMENTE as chaves de variável abaixo no formato {{chave}}:",
    catalogLines,
    "Para dados específicos que não existem no catálogo acima (ex.: nome do sócio do cliente, endereço de instalação diferente, SLA específico), crie um campo personalizado em `suggestedCustomFields` e use {{custom.<key>}} no texto.",
    "Inclua lembrete breve em `summaryNotes` de que modelos gerados por IA devem ser revisados pelo jurídico da empresa.",
  ].join("\n\n");

  const userPrompt =
    input.mode === "import_to_template"
      ? `Converta o contrato abaixo em um modelo reutilizável para o Fácila ERP. Preserve o sentido jurídico original, organize em seções claras com headings e parágrafos, e substitua todos os dados fixos (nomes, CNPJs, CPFs, endereços, valores, datas, equipamentos) pelas variáveis {{...}} do catálogo ou {{custom.*}}:\n\n---\n${input.sourceText}\n---`
      : `Redija uma ou mais cláusulas contratuais profissionais para a categoria "${input.category || "service_contract"}" atendendo à seguinte solicitação do usuário:\n\n"${input.prompt}"`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: "application/json",
          responseSchema: CONTRACT_AI_RESPONSE_SCHEMA,
        },
      }),
    });

    const json = (await response.json()) as GeminiApiResponse;
    if (!response.ok || json.error) {
      const errMsg = json.error?.message || `Gemini HTTP ${response.status}`;
      await recordAiUsageLog({
        companyId: ctx.companyId,
        userId: ctx.userId,
        feature: "summary",
        billingMode,
        model,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        status: "error",
        errorMessage: errMsg.slice(0, 500),
      });
      return { success: false, error: `Falha no assistente de IA: ${errMsg}` };
    }

    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const parsed = JSON.parse(rawText) as {
      suggestedTitle?: string | null;
      summaryNotes?: string;
      sections?: AiContractSection[];
      suggestedCustomFields?: unknown;
    };

    const customFields = sanitizeCustomFields(parsed.suggestedCustomFields);
    const sections = Array.isArray(parsed.sections) ? parsed.sections : [];
    const tiptapNodes = aiSectionsToTiptapNodes(sections, customFields);

    const inputTokens = json.usageMetadata?.promptTokenCount ?? 0;
    const outputTokens = json.usageMetadata?.candidatesTokenCount ?? 0;
    const estimatedCostUsd = Number(
      ((inputTokens * 0.0000001) + (outputTokens * 0.0000004)).toFixed(6),
    );

    await recordAiUsageLog({
      companyId: ctx.companyId,
      userId: ctx.userId,
      feature: "summary",
      billingMode,
      model,
      inputTokens,
      outputTokens,
      estimatedCostUsd,
      status: "success",
    });

    return {
      success: true,
      data: {
        suggestedTitle: parsed.suggestedTitle?.trim() || null,
        summaryNotes:
          parsed.summaryNotes?.trim() ||
          "Conteúdo gerado com sucesso. Recomendamos revisão jurídica antes do uso definitivo.",
        tiptapNodes,
        suggestedCustomFields: customFields,
        modelUsed: model,
      },
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    await recordAiUsageLog({
      companyId: ctx.companyId,
      userId: ctx.userId,
      feature: "summary",
      billingMode,
      model,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      status: "error",
      errorMessage: detail.slice(0, 500),
    });
    return {
      success: false,
      error: `Erro ao processar resposta do assistente de IA: ${detail}`,
    };
  }
}
