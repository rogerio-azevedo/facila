import "server-only";

import { eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { companyAiSettings } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type CompanyAiSettingsRecord = typeof companyAiSettings.$inferSelect;

export const DEFAULT_MONTHLY_AI_QUOTA = 300;
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-lite";

export async function getCompanyAiSettingsInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyAiSettingsRecord | undefined> {
  return dbOrTx(tx).query.companyAiSettings.findFirst({
    where: eq(companyAiSettings.companyId, companyId),
  });
}

export async function upsertCompanyAiSettingsRecord(
  companyId: string,
  patch: {
    enabled: boolean;
    voiceCloseEnabled: boolean;
    mode: "platform_included" | "byok";
    model: string;
    encryptedApiKey?: string | null;
    apiKeyLast4?: string | null;
    updatedByUserId: string;
  },
  tx?: DbTransaction,
): Promise<CompanyAiSettingsRecord> {
  const existing = await getCompanyAiSettingsInternal(companyId, tx);

  if (existing) {
    const [updated] = await dbOrTx(tx)
      .update(companyAiSettings)
      .set({
        enabled: patch.enabled,
        voiceCloseEnabled: patch.voiceCloseEnabled,
        mode: patch.mode,
        model: patch.model,
        ...(patch.encryptedApiKey !== undefined
          ? { encryptedApiKey: patch.encryptedApiKey }
          : {}),
        ...(patch.apiKeyLast4 !== undefined ? { apiKeyLast4: patch.apiKeyLast4 } : {}),
        updatedByUserId: patch.updatedByUserId,
        updatedAt: new Date(),
      })
      .where(eq(companyAiSettings.id, existing.id))
      .returning();

    return updated!;
  }

  const [created] = await dbOrTx(tx)
    .insert(companyAiSettings)
    .values({
      companyId,
      enabled: patch.enabled,
      voiceCloseEnabled: patch.voiceCloseEnabled,
      mode: patch.mode,
      provider: "google_gemini",
      model: patch.model,
      encryptedApiKey: patch.encryptedApiKey ?? null,
      apiKeyLast4: patch.apiKeyLast4 ?? null,
      monthlyIncludedQuota: DEFAULT_MONTHLY_AI_QUOTA,
      updatedByUserId: patch.updatedByUserId,
    })
    .returning();

  return created!;
}
