import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";

import { computeReceivableNetBoletoAmount, getTodayYmdBrazil } from "@/lib/inter-helpers";
import {
  computeAgingBucket,
  computeMonthlyNormalizedAmount,
  daysLateBetweenYmd,
  enumerateMonthsBetween,
  round2,
  type AgingBucketKey,
} from "@/lib/reports-math";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  accountsPayable,
  accountsReceivable,
  bankAccounts,
  bankTransactions,
  clients,
  contracts,
  issuers,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type ExecutiveDashboardDTO = {
  referenceMonth: string;
  kpis: {
    mrr: number;
    arr: number;
    activeContractsCount: number;
    receivedThisMonth: number;
    pendingReceivablesTotal: number;
    pendingReceivablesCount: number;
    overdueReceivablesTotal: number;
    overdueReceivablesCount: number;
    pendingPayablesTotal: number;
    pendingPayablesCount: number;
    overduePayablesTotal: number;
    overduePayablesCount: number;
    consolidatedBalance: number;
    unmatchedTransactionsCount: number;
  };
  aging: Record<AgingBucketKey, { count: number; amount: number }>;
  bankAccounts: Array<{
    id: string;
    name: string;
    bankCode: string | null;
    isDefault: boolean;
    balance: number;
    unmatchedCount: number;
  }>;
  cashFlowSeries: Array<{
    month: string;
    inflow: number;
    outflow: number;
    net: number;
  }>;
  alerts: {
    expiringCertificates: Array<{
      issuerId: string;
      legalName: string;
      validUntilYmd: string;
      daysRemaining: number;
    }>;
    upcomingReadjustments: Array<{
      contractId: string;
      contractName: string;
      clientName: string;
      amount: number;
      readjustmentMonth: number;
      readjustmentIndex: string | null;
    }>;
  };
};

function monthRangeUtc(yearMonth: string): { start: Date; end: Date; startYmd: string; endYmd: string } {
  const [yStr, mStr] = yearMonth.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return {
    start,
    end,
    startYmd: start.toISOString().slice(0, 10),
    endYmd: end.toISOString().slice(0, 10),
  };
}

function addMonthsToYearMonth(yearMonth: string, delta: number): string {
  const [yStr, mStr] = yearMonth.split("-");
  const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function getExecutiveDashboard(): Promise<ExecutiveDashboardDTO> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "reports:read")) {
    throw new ForbiddenError();
  }

  const todayYmd = getTodayYmdBrazil();
  const currentYear = Number(todayYmd.slice(0, 4));
  const currentMonthNum = Number(todayYmd.slice(5, 7));
  const nextMonthNum = currentMonthNum === 12 ? 1 : currentMonthNum + 1;
  const currentYearMonth = todayYmd.slice(0, 7);
  const currentRange = monthRangeUtc(currentYearMonth);
  const sixMonthsStartYm = addMonthsToYearMonth(currentYearMonth, -5);
  const sixMonthsStart = monthRangeUtc(sixMonthsStartYm);

  const [
    activeContracts,
    openReceivables,
    monthReceivedRow,
    openPayables,
    bankAccountRows,
    recentBankTxs,
    activeIssuers,
    unmatchedCountRow,
  ] = await Promise.all([
    db
      .select({
        id: contracts.id,
        name: contracts.name,
        amount: contracts.amount,
        billingCycle: contracts.billingCycle,
        readjustmentMonth: contracts.readjustmentMonth,
        readjustmentIndex: contracts.readjustmentIndex,
        lastReadjustedAt: contracts.lastReadjustedAt,
        clientName: clients.name,
      })
      .from(contracts)
      .innerJoin(clients, eq(contracts.clientId, clients.id))
      .where(
        and(
          eq(contracts.companyId, ctx.companyId),
          eq(contracts.status, "active"),
          isNull(contracts.archivedAt),
        ),
      ),
    db
      .select({
        id: accountsReceivable.id,
        amount: accountsReceivable.amount,
        unconditionalDiscount: accountsReceivable.unconditionalDiscount,
        withheldTotal: accountsReceivable.withheldTotal,
        paidAmount: accountsReceivable.paidAmount,
        dueDate: accountsReceivable.dueDate,
      })
      .from(accountsReceivable)
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          inArray(accountsReceivable.status, ["pending", "partially_paid"]),
          isNull(accountsReceivable.archivedAt),
        ),
      ),
    db
      .select({
        total: sql<string>`coalesce(sum(coalesce(${accountsReceivable.paidAmount}, ${accountsReceivable.amount})), 0)::text`,
      })
      .from(accountsReceivable)
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          inArray(accountsReceivable.status, ["paid", "partially_paid"]),
          gte(accountsReceivable.paymentDate, currentRange.start),
          lte(accountsReceivable.paymentDate, currentRange.end),
          isNull(accountsReceivable.archivedAt),
        ),
      ),
    db
      .select({
        amount: accountsPayable.amount,
        paidAmount: accountsPayable.paidAmount,
        dueDate: accountsPayable.dueDate,
      })
      .from(accountsPayable)
      .where(
        and(
          eq(accountsPayable.companyId, ctx.companyId),
          inArray(accountsPayable.status, ["pending", "partially_paid"]),
          isNull(accountsPayable.archivedAt),
        ),
      ),
    db
      .select({
        id: bankAccounts.id,
        name: bankAccounts.name,
        bankCode: bankAccounts.bankCode,
        isDefault: bankAccounts.isDefault,
        balance: sql<string>`coalesce(sum(${bankTransactions.amount}), 0)::text`,
        unmatchedCount: sql<number>`count(*) filter (where ${bankTransactions.status} = 'unmatched')::int`,
      })
      .from(bankAccounts)
      .leftJoin(
        bankTransactions,
        and(
          eq(bankTransactions.bankAccountId, bankAccounts.id),
          eq(bankTransactions.companyId, ctx.companyId),
        ),
      )
      .where(
        and(
          eq(bankAccounts.companyId, ctx.companyId),
          eq(bankAccounts.status, "active"),
          isNull(bankAccounts.archivedAt),
        ),
      )
      .groupBy(bankAccounts.id)
      .orderBy(asc(bankAccounts.name)),
    db
      .select({
        month: sql<string>`to_char(${bankTransactions.postedAt}, 'YYYY-MM')`,
        inflow: sql<string>`coalesce(sum(case when ${bankTransactions.amount} > 0 then ${bankTransactions.amount} else 0 end), 0)::text`,
        outflow: sql<string>`coalesce(sum(case when ${bankTransactions.amount} < 0 then abs(${bankTransactions.amount}) else 0 end), 0)::text`,
      })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          ne(bankTransactions.source, "opening_balance"),
          ne(bankTransactions.source, "transfer"),
          ne(bankTransactions.status, "ignored"),
          gte(bankTransactions.postedAt, sixMonthsStart.start),
          lte(bankTransactions.postedAt, currentRange.end),
        ),
      )
      .groupBy(sql`to_char(${bankTransactions.postedAt}, 'YYYY-MM')`)
      .orderBy(asc(sql`to_char(${bankTransactions.postedAt}, 'YYYY-MM')`)),
    db
      .select({
        id: issuers.id,
        legalName: issuers.legalName,
        certificateExpiresAt: issuers.certificateExpiresAt,
      })
      .from(issuers)
      .where(
        and(
          eq(issuers.companyId, ctx.companyId),
          eq(issuers.status, "active"),
        ),
      ),
    db
      .select({
        count: sql<number>`count(*)::int`,
      })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          eq(bankTransactions.status, "unmatched"),
        ),
      ),
  ]);

  const mrr = round2(
    activeContracts.reduce(
      (sum, c) => sum + computeMonthlyNormalizedAmount(Number(c.amount), c.billingCycle),
      0,
    ),
  );
  const arr = round2(mrr * 12);

  let pendingReceivablesTotal = 0;
  let overdueReceivablesTotal = 0;
  let overdueReceivablesCount = 0;
  const aging: Record<AgingBucketKey, { count: number; amount: number }> = {
    "1-15": { count: 0, amount: 0 },
    "16-30": { count: 0, amount: 0 },
    "31-60": { count: 0, amount: 0 },
    "60+": { count: 0, amount: 0 },
  };

  for (const r of openReceivables) {
    const netAmount = computeReceivableNetBoletoAmount({
      amount: r.amount,
      unconditionalDiscount: r.unconditionalDiscount,
      withheldTotal: r.withheldTotal,
    });
    const remaining = Math.max(0, round2(netAmount - Number(r.paidAmount ?? 0)));
    pendingReceivablesTotal = round2(pendingReceivablesTotal + remaining);

    const dueYmd = r.dueDate.toISOString().slice(0, 10);
    if (dueYmd < todayYmd && remaining > 0) {
      overdueReceivablesTotal = round2(overdueReceivablesTotal + remaining);
      overdueReceivablesCount += 1;
      const bucket = computeAgingBucket(daysLateBetweenYmd(dueYmd, todayYmd));
      aging[bucket].count += 1;
      aging[bucket].amount = round2(aging[bucket].amount + remaining);
    }
  }

  let pendingPayablesTotal = 0;
  let overduePayablesTotal = 0;
  let overduePayablesCount = 0;

  for (const p of openPayables) {
    const remaining = Math.max(0, round2(Number(p.amount) - Number(p.paidAmount ?? 0)));
    pendingPayablesTotal = round2(pendingPayablesTotal + remaining);
    const dueYmd = p.dueDate.toISOString().slice(0, 10);
    if (dueYmd < todayYmd && remaining > 0) {
      overduePayablesTotal = round2(overduePayablesTotal + remaining);
      overduePayablesCount += 1;
    }
  }

  const accountsSummary = bankAccountRows.map((b) => ({
    id: b.id,
    name: b.name,
    bankCode: b.bankCode,
    isDefault: b.isDefault,
    balance: round2(Number(b.balance)),
    unmatchedCount: Number(b.unmatchedCount ?? 0),
  }));
  const consolidatedBalance = round2(
    accountsSummary.reduce((sum, acc) => sum + acc.balance, 0),
  );

  // Série completa de 6 meses (incluindo meses sem movimentação)
  const allSixMonths = enumerateMonthsBetween(
    sixMonthsStart.startYmd,
    currentRange.endYmd,
  );
  const txByMonth = new Map(recentBankTxs.map((r) => [r.month, r]));
  const cashFlowSeries = allSixMonths.map((month) => {
    const row = txByMonth.get(month);
    const inflow = round2(Number(row?.inflow ?? 0));
    const outflow = round2(Number(row?.outflow ?? 0));
    return {
      month,
      inflow,
      outflow,
      net: round2(inflow - outflow),
    };
  });

  // Alertas proativos
  const nowMs = Date.now();
  const expiringCertificates = activeIssuers
    .filter((i) => i.certificateExpiresAt)
    .map((i) => {
      const daysRemaining = Math.ceil(
        (i.certificateExpiresAt!.getTime() - nowMs) / 86_400_000,
      );
      return {
        issuerId: i.id,
        legalName: i.legalName,
        validUntilYmd: i.certificateExpiresAt!.toISOString().slice(0, 10),
        daysRemaining,
      };
    })
    .filter((i) => i.daysRemaining <= 60)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);

  const upcomingReadjustments = activeContracts
    .filter((c) => {
      if (
        c.readjustmentMonth !== currentMonthNum &&
        c.readjustmentMonth !== nextMonthNum
      ) {
        return false;
      }
      if (c.lastReadjustedAt && c.lastReadjustedAt.getUTCFullYear() >= currentYear) {
        return false;
      }
      return true;
    })
    .map((c) => ({
      contractId: c.id,
      contractName: c.name,
      clientName: c.clientName,
      amount: round2(Number(c.amount)),
      readjustmentMonth: c.readjustmentMonth!,
      readjustmentIndex: c.readjustmentIndex,
    }));

  return {
    referenceMonth: currentYearMonth,
    kpis: {
      mrr,
      arr,
      activeContractsCount: activeContracts.length,
      receivedThisMonth: round2(Number(monthReceivedRow[0]?.total ?? 0)),
      pendingReceivablesTotal,
      pendingReceivablesCount: openReceivables.length,
      overdueReceivablesTotal,
      overdueReceivablesCount,
      pendingPayablesTotal,
      pendingPayablesCount: openPayables.length,
      overduePayablesTotal,
      overduePayablesCount,
      consolidatedBalance,
      unmatchedTransactionsCount: Number(unmatchedCountRow[0]?.count ?? 0),
    },
    aging,
    bankAccounts: accountsSummary,
    cashFlowSeries,
    alerts: {
      expiringCertificates,
      upcomingReadjustments,
    },
  };
}
