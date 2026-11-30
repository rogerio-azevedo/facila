import "server-only";

import { and, eq, gte, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";

import { computeReceivableNetBoletoAmount, getTodayYmdBrazil } from "@/lib/inter-helpers";
import {
  buildCashFlowSeries,
  round2,
  type CashFlowMonthRow,
} from "@/lib/reports-math";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  accountsPayable,
  accountsReceivable,
  bankTransactions,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type CashFlowReportDTO = {
  from: string;
  to: string;
  openingBalance: number;
  endingBalance: number;
  totals: {
    realizedInflow: number;
    realizedOutflow: number;
    projectedInflow: number;
    projectedOutflow: number;
    totalNet: number;
  };
  series: CashFlowMonthRow[];
};

function addMonthsEndYmd(fromYmd: string, monthsAhead: number): string {
  const year = Number(fromYmd.slice(0, 4));
  const month = Number(fromYmd.slice(5, 7));
  const endDate = new Date(Date.UTC(year, month - 1 + monthsAhead + 1, 0));
  return endDate.toISOString().slice(0, 10);
}

export async function getCashFlowReport(params: {
  from?: string;
  to?: string;
}): Promise<CashFlowReportDTO> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "reports:read")) {
    throw new ForbiddenError();
  }

  const todayYmd = getTodayYmdBrazil();
  const defaultFrom = `${todayYmd.slice(0, 7)}-01`;
  const fromYmd =
    params.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? params.from : defaultFrom;
  const toYmd =
    params.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to)
      ? params.to
      : addMonthsEndYmd(fromYmd, 3);

  const fromDate = new Date(`${fromYmd}T00:00:00.000Z`);
  const toDate = new Date(`${toYmd}T00:00:00.000Z`);

  const [openingRow, realizedRows, openReceivables, openPayables] = await Promise.all([
    db
      .select({
        balance: sql<string>`coalesce(sum(${bankTransactions.amount}), 0)::text`,
      })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          ne(bankTransactions.status, "ignored"),
          or(
            lt(bankTransactions.postedAt, fromDate),
            and(
              eq(bankTransactions.source, "opening_balance"),
              lte(bankTransactions.postedAt, toDate),
            ),
          )!,
        ),
      ),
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
          gte(bankTransactions.postedAt, fromDate),
          lte(bankTransactions.postedAt, toDate),
        ),
      )
      .groupBy(sql`to_char(${bankTransactions.postedAt}, 'YYYY-MM')`),
    db
      .select({
        dueDate: accountsReceivable.dueDate,
        amount: accountsReceivable.amount,
        unconditionalDiscount: accountsReceivable.unconditionalDiscount,
        withheldTotal: accountsReceivable.withheldTotal,
        paidAmount: accountsReceivable.paidAmount,
      })
      .from(accountsReceivable)
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          inArray(accountsReceivable.status, ["pending", "partially_paid"]),
          isNull(accountsReceivable.archivedAt),
          gte(accountsReceivable.dueDate, fromDate),
          lte(accountsReceivable.dueDate, toDate),
        ),
      ),
    db
      .select({
        dueDate: accountsPayable.dueDate,
        amount: accountsPayable.amount,
        paidAmount: accountsPayable.paidAmount,
      })
      .from(accountsPayable)
      .where(
        and(
          eq(accountsPayable.companyId, ctx.companyId),
          inArray(accountsPayable.status, ["pending", "partially_paid"]),
          isNull(accountsPayable.archivedAt),
          gte(accountsPayable.dueDate, fromDate),
          lte(accountsPayable.dueDate, toDate),
        ),
      ),
  ]);

  const openingBalance = round2(Number(openingRow[0]?.balance ?? 0));

  const realizedByMonth: Record<string, { inflow: number; outflow: number }> = {};
  for (const row of realizedRows) {
    realizedByMonth[row.month] = {
      inflow: round2(Number(row.inflow)),
      outflow: round2(Number(row.outflow)),
    };
  }

  const projectedInByMonth: Record<string, number> = {};
  for (const ar of openReceivables) {
    const net = computeReceivableNetBoletoAmount({
      amount: ar.amount,
      unconditionalDiscount: ar.unconditionalDiscount,
      withheldTotal: ar.withheldTotal,
    });
    const remaining = Math.max(0, round2(net - Number(ar.paidAmount ?? 0)));
    if (remaining <= 0) continue;
    const monthKey = ar.dueDate.toISOString().slice(0, 7);
    projectedInByMonth[monthKey] = round2((projectedInByMonth[monthKey] ?? 0) + remaining);
  }

  const projectedOutByMonth: Record<string, number> = {};
  for (const ap of openPayables) {
    const remaining = Math.max(0, round2(Number(ap.amount) - Number(ap.paidAmount ?? 0)));
    if (remaining <= 0) continue;
    const monthKey = ap.dueDate.toISOString().slice(0, 7);
    projectedOutByMonth[monthKey] = round2((projectedOutByMonth[monthKey] ?? 0) + remaining);
  }

  const series = buildCashFlowSeries({
    from: fromYmd,
    to: toYmd,
    openingBalanceBeforePeriod: openingBalance,
    realizedByMonth,
    projectedInByMonth,
    projectedOutByMonth,
  });

  const totals = series.reduce(
    (acc, row) => ({
      realizedInflow: round2(acc.realizedInflow + row.realizedInflow),
      realizedOutflow: round2(acc.realizedOutflow + row.realizedOutflow),
      projectedInflow: round2(acc.projectedInflow + row.projectedInflow),
      projectedOutflow: round2(acc.projectedOutflow + row.projectedOutflow),
      totalNet: round2(acc.totalNet + row.totalNet),
    }),
    {
      realizedInflow: 0,
      realizedOutflow: 0,
      projectedInflow: 0,
      projectedOutflow: 0,
      totalNet: 0,
    },
  );

  const endingBalance =
    series.length > 0 ? series[series.length - 1]!.cumulativeBalance : openingBalance;

  return {
    from: fromYmd,
    to: toYmd,
    openingBalance,
    endingBalance,
    totals,
    series,
  };
}
