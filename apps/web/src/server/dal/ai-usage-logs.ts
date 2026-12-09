import "server-only";

import { and, count, desc, eq, gte, sql } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { aiUsageLogs } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type AiUsageLogRecord = typeof aiUsageLogs.$inferSelect;

export function getStartOfCurrentMonthUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
}

export async function recordAiUsageLog(
  input: {
    companyId: string;
    userId?: string | null;
    serviceOrderId?: string | null;
    feature: "voice_close" | "summary";
    billingMode: "platform_included" | "byok";
    model: string;
    audioDurationSeconds?: number | null;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    status: "success" | "error" | "quota_exceeded";
    errorMessage?: string | null;
  },
  tx?: DbTransaction,
): Promise<AiUsageLogRecord> {
  const [created] = await dbOrTx(tx)
    .insert(aiUsageLogs)
    .values({
      companyId: input.companyId,
      userId: input.userId ?? null,
      serviceOrderId: input.serviceOrderId ?? null,
      feature: input.feature,
      billingMode: input.billingMode,
      model: input.model,
      audioDurationSeconds: input.audioDurationSeconds ?? null,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      estimatedCostUsd: input.estimatedCostUsd.toFixed(6),
      status: input.status,
      errorMessage: input.errorMessage ?? null,
    })
    .returning();

  return created!;
}

export async function getMonthlyAiUsageSummaryInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<{
  successCount: number;
  platformIncludedCount: number;
  byokCount: number;
  totalEstimatedCostUsd: number;
  totalInputTokens: number;
  totalOutputTokens: number;
}> {
  const monthStart = getStartOfCurrentMonthUtc();
  const [row] = await dbOrTx(tx)
    .select({
      successCount: sql<number>`count(*) filter (where ${aiUsageLogs.status} = 'success')::int`,
      platformIncludedCount: sql<number>`count(*) filter (where ${aiUsageLogs.status} = 'success' and ${aiUsageLogs.billingMode} = 'platform_included')::int`,
      byokCount: sql<number>`count(*) filter (where ${aiUsageLogs.status} = 'success' and ${aiUsageLogs.billingMode} = 'byok')::int`,
      totalEstimatedCostUsd: sql<string>`coalesce(sum(${aiUsageLogs.estimatedCostUsd}), 0)::text`,
      totalInputTokens: sql<number>`coalesce(sum(${aiUsageLogs.inputTokens}), 0)::int`,
      totalOutputTokens: sql<number>`coalesce(sum(${aiUsageLogs.outputTokens}), 0)::int`,
    })
    .from(aiUsageLogs)
    .where(
      and(
        eq(aiUsageLogs.companyId, companyId),
        gte(aiUsageLogs.createdAt, monthStart),
      ),
    );

  return {
    successCount: Number(row?.successCount ?? 0),
    platformIncludedCount: Number(row?.platformIncludedCount ?? 0),
    byokCount: Number(row?.byokCount ?? 0),
    totalEstimatedCostUsd: Number(row?.totalEstimatedCostUsd ?? 0),
    totalInputTokens: Number(row?.totalInputTokens ?? 0),
    totalOutputTokens: Number(row?.totalOutputTokens ?? 0),
  };
}

export async function listRecentAiUsageLogsInternal(
  companyId: string,
  limit = 30,
  tx?: DbTransaction,
): Promise<AiUsageLogRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(aiUsageLogs)
    .where(eq(aiUsageLogs.companyId, companyId))
    .orderBy(desc(aiUsageLogs.createdAt))
    .limit(limit);
}

export async function countCompanyAiUsageInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<number> {
  const [row] = await dbOrTx(tx)
    .select({ total: count() })
    .from(aiUsageLogs)
    .where(eq(aiUsageLogs.companyId, companyId));
  return Number(row?.total ?? 0);
}
