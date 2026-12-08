import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { resolveDunningKindForReceivable } from "@/lib/billing-comms";
import { getTodayYmdBrazil } from "@/lib/inter-helpers";
import { sendBillingEmailForReceivable } from "@/server/billing/dispatch";
import { hasSentDunningCommunicationTodayForCompany } from "@/server/dal/billing-communications";
import { db } from "@/server/db";
import { accountsReceivable, companyFinanceSettings } from "@/server/db/schema";

export type CompanyDunningSummary = {
  companyId: string;
  skipped: boolean;
  checked: number;
  eligible: number;
  sent: number;
  alreadySentToday: number;
  failed: number;
  errors: string[];
};

export async function runDunningForCompany(
  companyId: string,
  options?: { sentByUserId?: string | null },
): Promise<CompanyDunningSummary> {
  const [settings] = await db
    .select()
    .from(companyFinanceSettings)
    .where(eq(companyFinanceSettings.companyId, companyId))
    .limit(1);

  if (!settings?.dunningEnabled) {
    return {
      companyId,
      skipped: true,
      checked: 0,
      eligible: 0,
      sent: 0,
      alreadySentToday: 0,
      failed: 0,
      errors: [],
    };
  }

  const todayYmd = getTodayYmdBrazil();

  const openReceivables = await db
    .select({
      id: accountsReceivable.id,
      dueDate: accountsReceivable.dueDate,
    })
    .from(accountsReceivable)
    .where(
      and(
        eq(accountsReceivable.companyId, companyId),
        inArray(accountsReceivable.status, ["pending", "partially_paid"]),
        isNull(accountsReceivable.archivedAt),
      ),
    );

  let eligible = 0;
  let sent = 0;
  let alreadySentToday = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const rec of openReceivables) {
    const dueDateYmd = rec.dueDate.toISOString().slice(0, 10);
    const kind = resolveDunningKindForReceivable({
      dueDateYmd,
      todayYmd,
      daysBefore: settings.dunningDaysBefore,
      daysAfter: settings.dunningDaysAfter,
    });

    if (!kind) continue;
    eligible += 1;

    const alreadySent = await hasSentDunningCommunicationTodayForCompany({
      companyId,
      accountReceivableId: rec.id,
      kind,
      todayBrazilYmd: todayYmd,
    });

    if (alreadySent) {
      alreadySentToday += 1;
      continue;
    }

    const res = await sendBillingEmailForReceivable({
      companyId,
      accountReceivableId: rec.id,
      kind,
      sentByUserId: options?.sentByUserId ?? null,
    });

    if (res.sent) {
      sent += 1;
    } else {
      failed += 1;
      if (res.reason) {
        errors.push(`${rec.id.slice(0, 8)}: ${res.reason}`);
      }
    }
  }

  return {
    companyId,
    skipped: false,
    checked: openReceivables.length,
    eligible,
    sent,
    alreadySentToday,
    failed,
    errors,
  };
}

export async function runDunningForAllEnabledCompanies(): Promise<{
  companiesProcessed: number;
  totalSent: number;
  totalAlreadySentToday: number;
  totalFailed: number;
  results: CompanyDunningSummary[];
}> {
  const enabledCompanies = await db
    .select({ companyId: companyFinanceSettings.companyId })
    .from(companyFinanceSettings)
    .where(eq(companyFinanceSettings.dunningEnabled, true));

  const results: CompanyDunningSummary[] = [];
  let totalSent = 0;
  let totalAlreadySentToday = 0;
  let totalFailed = 0;

  for (const row of enabledCompanies) {
    const summary = await runDunningForCompany(row.companyId);
    results.push(summary);
    totalSent += summary.sent;
    totalAlreadySentToday += summary.alreadySentToday;
    totalFailed += summary.failed;
  }

  return {
    companiesProcessed: enabledCompanies.length,
    totalSent,
    totalAlreadySentToday,
    totalFailed,
    results,
  };
}
