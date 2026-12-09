"use server";

import { aiUsageLogQuerySchema } from "@/schemas/ai-usage-logs";
import {
  getMonthlyAiUsageSummaryInternal,
  listRecentAiUsageLogsInternal,
} from "@/server/dal/ai-usage-logs";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export async function getCompanyAiUsageOverviewAction(input?: unknown) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    throw new ForbiddenError();
  }

  const parsed = aiUsageLogQuerySchema.safeParse(input ?? {});
  const limit = parsed.success ? parsed.data.limit : 30;

  const [summary, logs] = await Promise.all([
    getMonthlyAiUsageSummaryInternal(ctx.companyId),
    listRecentAiUsageLogsInternal(ctx.companyId, limit),
  ]);

  return { summary, logs };
}
