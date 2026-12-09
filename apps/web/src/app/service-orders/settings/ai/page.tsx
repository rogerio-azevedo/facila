import { redirect } from "next/navigation";

import { ServiceOrdersAiSettingsWorkspace } from "@/components/service-orders/service-orders-ai-settings-workspace";
import {
  getMonthlyAiUsageSummaryInternal,
  listRecentAiUsageLogsInternal,
} from "@/server/dal/ai-usage-logs";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_MONTHLY_AI_QUOTA,
  getCompanyAiSettingsInternal,
} from "@/server/dal/company-ai-settings";
import { requireCompanyContext } from "@/server/dal/context";
import { listMobileSessionsForCompany } from "@/server/dal/mobile-sessions";
import { getUserById } from "@/server/dal/users";
import { can } from "@/server/policies";

export default async function ServiceOrdersAiSettingsPage() {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "ai-settings:manage")) {
    redirect("/service-orders/settings");
  }

  const [settings, monthlyUsage, recentLogs, mobileSessions] = await Promise.all([
    getCompanyAiSettingsInternal(ctx.companyId),
    getMonthlyAiUsageSummaryInternal(ctx.companyId),
    listRecentAiUsageLogsInternal(ctx.companyId, 25),
    listMobileSessionsForCompany(ctx.companyId),
  ]);

  const userIds = [
    ...new Set([
      ...recentLogs.map((l) => l.userId).filter((id): id is string => Boolean(id)),
      ...mobileSessions.map((s) => s.userId),
    ]),
  ];
  const users = await Promise.all(userIds.map((id) => getUserById(id)));
  const userNameById = new Map(
    users
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .map((u) => [u.id, u.name || u.email] as const),
  );

  return (
    <ServiceOrdersAiSettingsWorkspace
      platformKeyConfigured={Boolean(process.env.GEMINI_API_KEY?.trim())}
      settings={{
        enabled: settings?.enabled ?? true,
        voiceCloseEnabled: settings?.voiceCloseEnabled ?? true,
        mode: settings?.mode ?? "platform_included",
        model: (settings?.model === "gemini-2.5-flash"
          ? "gemini-2.5-flash"
          : DEFAULT_GEMINI_MODEL),
        hasByokKey: Boolean(settings?.encryptedApiKey),
        apiKeyLast4: settings?.apiKeyLast4 ?? null,
        monthlyIncludedQuota: settings?.monthlyIncludedQuota ?? DEFAULT_MONTHLY_AI_QUOTA,
      }}
      monthlyUsage={monthlyUsage}
      recentLogs={recentLogs.map((log) => ({
        id: log.id,
        userName: log.userId ? (userNameById.get(log.userId) ?? "Técnico") : "Sistema",
        billingMode: log.billingMode,
        model: log.model,
        audioDurationSeconds: log.audioDurationSeconds,
        inputTokens: log.inputTokens,
        outputTokens: log.outputTokens,
        estimatedCostUsd: Number(log.estimatedCostUsd),
        status: log.status,
        errorMessage: log.errorMessage,
        createdAt: log.createdAt.toISOString(),
      }))}
      mobileSessions={mobileSessions.map((s) => ({
        id: s.id,
        userId: s.userId,
        userName: userNameById.get(s.userId) ?? "Usuário",
        deviceName: s.deviceName ?? "Dispositivo móvel",
        platform: s.platform,
        appVersion: s.appVersion,
        lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
        lastUsedAt: s.lastUsedAt.toISOString(),
      }))}
    />
  );
}
