"use server";

import { revalidatePath } from "next/cache";

import { companyAiSettingsSchema } from "@/schemas/company-ai-settings";
import {
  getCompanyAiSettingsInternal,
  upsertCompanyAiSettingsRecord,
} from "@/server/dal/company-ai-settings";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";
import { decryptSecret, encryptSecret } from "@/server/security/certificate-crypto";

export type CompanyAiSettingsActionState = {
  success?: boolean;
  error?: string;
  message?: string;
};

export async function saveCompanyAiSettingsAction(
  input: unknown,
): Promise<CompanyAiSettingsActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "ai-settings:manage")) {
    throw new ForbiddenError();
  }

  const parsed = companyAiSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Configuração de IA inválida.",
    };
  }

  const data = parsed.data;
  const existing = await getCompanyAiSettingsInternal(ctx.companyId);

  let encryptedApiKey: string | null | undefined = undefined;
  let apiKeyLast4: string | null | undefined = undefined;

  if (data.clearApiKey) {
    encryptedApiKey = null;
    apiKeyLast4 = null;
  } else if (data.apiKey && data.apiKey.trim().length > 0) {
    const cleanKey = data.apiKey.trim();
    if (cleanKey.length < 16) {
      return { error: "A chave da API Google Gemini parece curta demais." };
    }
    encryptedApiKey = encryptSecret(cleanKey);
    apiKeyLast4 = cleanKey.slice(-4);
  }

  const willHaveByokKey =
    encryptedApiKey !== undefined
      ? Boolean(encryptedApiKey)
      : Boolean(existing?.encryptedApiKey);

  if (data.mode === "byok" && !willHaveByokKey) {
    return {
      error:
        "Para ativar o modo chave própria (BYOK), informe uma API Key válida do Google AI Studio.",
    };
  }

  await upsertCompanyAiSettingsRecord(ctx.companyId, {
    enabled: data.enabled,
    voiceCloseEnabled: data.voiceCloseEnabled,
    mode: data.mode,
    model: data.model,
    encryptedApiKey,
    apiKeyLast4,
    updatedByUserId: ctx.userId,
  });

  revalidatePath("/service-orders/settings");
  revalidatePath("/service-orders/settings/ai");
  return {
    success: true,
    message: "Configurações de IA salvas com sucesso.",
  };
}

export async function testCompanyGeminiKeyAction(
  candidateApiKey?: string | null,
): Promise<CompanyAiSettingsActionState> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "ai-settings:manage")) {
    throw new ForbiddenError();
  }

  let keyToTest = candidateApiKey?.trim() || "";
  if (!keyToTest) {
    const settings = await getCompanyAiSettingsInternal(ctx.companyId);
    if (settings?.encryptedApiKey) {
      keyToTest = decryptSecret(settings.encryptedApiKey);
    }
  }

  if (!keyToTest) {
    return { error: "Informe ou salve uma chave API do Google Gemini antes de testar." };
  }

  try {
    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite",
      {
        method: "GET",
        headers: {
          "x-goog-api-key": keyToTest,
        },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!response.ok) {
      return {
        error: `Google Gemini recusou a chave (HTTP ${response.status}). Verifique se a Generative Language API está ativa.`,
      };
    }

    return {
      success: true,
      message: "Conexão validada com sucesso no Google Gemini (gemini-2.5-flash-lite)!",
    };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? `Falha ao conectar no Google Gemini: ${error.message}`
          : "Falha ao testar conexão com o Google Gemini.",
    };
  }
}
