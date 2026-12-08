import "server-only";

import { and, eq, gte, isNull, lte, ne } from "drizzle-orm";

import { getTodayYmdBrazil } from "@/lib/inter-helpers";
import {
  buildDreReport,
  round2,
  type DreEntryInput,
  type DreReportDTO,
} from "@/lib/reports-math";
import type { FinancialCategoryDreGroup } from "@/schemas/financial-categories";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  accountsPayable,
  accountsReceivable,
  bankTransactions,
  financialCategories,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type DreQueryParams = {
  from?: string;
  to?: string;
  basis?: "accrual" | "cash";
  costCenterId?: string | null;
};

function parseDateRange(from?: string, to?: string): {
  fromYmd: string;
  toYmd: string;
  fromDate: Date;
  toDate: Date;
} {
  const todayYmd = getTodayYmdBrazil();
  const year = todayYmd.slice(0, 4);
  const fromYmd =
    from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : `${year}-01-01`;
  const toYmd =
    to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : `${year}-12-31`;

  return {
    fromYmd,
    toYmd,
    fromDate: new Date(`${fromYmd}T00:00:00.000Z`),
    toDate: new Date(`${toYmd}T00:00:00.000Z`),
  };
}

export async function getDreReportForCompanyInternal(
  companyId: string,
  params: DreQueryParams,
): Promise<DreReportDTO> {
  const { fromYmd, toYmd, fromDate, toDate } = parseDateRange(params.from, params.to);
  const basis = params.basis === "cash" ? "cash" : "accrual";
  const costCenterId = params.costCenterId?.trim() || null;

  const categories = await db
    .select({
      id: financialCategories.id,
      code: financialCategories.code,
      name: financialCategories.name,
      dreGroup: financialCategories.dreGroup,
    })
    .from(financialCategories)
    .where(eq(financialCategories.companyId, companyId));

  const catById = new Map(categories.map((c) => [c.id, c]));
  const entries: DreEntryInput[] = [];

  if (basis === "cash") {
    const conditions = [
      eq(bankTransactions.companyId, companyId),
      ne(bankTransactions.source, "opening_balance"),
      ne(bankTransactions.source, "transfer"),
      ne(bankTransactions.status, "ignored"),
      gte(bankTransactions.postedAt, fromDate),
      lte(bankTransactions.postedAt, toDate),
    ];
    if (costCenterId) {
      conditions.push(eq(bankTransactions.costCenterId, costCenterId));
    }

    const txs = await db
      .select({
        postedAt: bankTransactions.postedAt,
        amount: bankTransactions.amount,
        categoryId: bankTransactions.categoryId,
      })
      .from(bankTransactions)
      .where(and(...conditions));

    for (const tx of txs) {
      const val = Number(tx.amount);
      if (!Number.isFinite(val) || val === 0) continue;

      const cat = tx.categoryId ? catById.get(tx.categoryId) : undefined;
      entries.push({
        monthKey: tx.postedAt.toISOString().slice(0, 7),
        categoryId: cat?.id ?? null,
        categoryCode: cat?.code ?? null,
        categoryName:
          cat?.name ?? (val >= 0 ? "Receitas sem categoria" : "Despesas sem categoria"),
        dreGroup:
          (cat?.dreGroup as FinancialCategoryDreGroup | undefined) ??
          (val >= 0 ? "gross_revenue" : "operating_expense"),
        signedAmount: val,
      });
    }
  } else {
    const arConditions = [
      eq(accountsReceivable.companyId, companyId),
      ne(accountsReceivable.status, "canceled"),
      isNull(accountsReceivable.archivedAt),
      gte(accountsReceivable.competenceDate, fromDate),
      lte(accountsReceivable.competenceDate, toDate),
    ];
    const apConditions = [
      eq(accountsPayable.companyId, companyId),
      ne(accountsPayable.status, "canceled"),
      isNull(accountsPayable.archivedAt),
      gte(accountsPayable.competenceDate, fromDate),
      lte(accountsPayable.competenceDate, toDate),
    ];

    if (costCenterId) {
      arConditions.push(eq(accountsReceivable.costCenterId, costCenterId));
      apConditions.push(eq(accountsPayable.costCenterId, costCenterId));
    }

    const [recs, pays] = await Promise.all([
      db
        .select({
          competenceDate: accountsReceivable.competenceDate,
          amount: accountsReceivable.amount,
          unconditionalDiscount: accountsReceivable.unconditionalDiscount,
          interestAmount: accountsReceivable.interestAmount,
          fineAmount: accountsReceivable.fineAmount,
          categoryId: accountsReceivable.categoryId,
        })
        .from(accountsReceivable)
        .where(and(...arConditions)),
      db
        .select({
          competenceDate: accountsPayable.competenceDate,
          amount: accountsPayable.amount,
          interestAmount: accountsPayable.interestAmount,
          fineAmount: accountsPayable.fineAmount,
          discountAmount: accountsPayable.discountAmount,
          categoryId: accountsPayable.categoryId,
        })
        .from(accountsPayable)
        .where(and(...apConditions)),
    ]);

    for (const r of recs) {
      const monthKey = r.competenceDate.toISOString().slice(0, 7);
      const netBase = Math.max(
        0,
        round2(Number(r.amount) - Number(r.unconditionalDiscount ?? 0)),
      );
      if (netBase > 0) {
        const cat = r.categoryId ? catById.get(r.categoryId) : undefined;
        entries.push({
          monthKey,
          categoryId: cat?.id ?? null,
          categoryCode: cat?.code ?? null,
          categoryName: cat?.name ?? "Receita de serviços (sem categoria)",
          dreGroup:
            (cat?.dreGroup as FinancialCategoryDreGroup | undefined) ?? "gross_revenue",
          signedAmount: netBase,
        });
      }

      const accessories = round2(
        Number(r.interestAmount ?? 0) + Number(r.fineAmount ?? 0),
      );
      if (accessories > 0) {
        entries.push({
          monthKey,
          categoryId: null,
          categoryCode: null,
          categoryName: "Juros e multas recebidos",
          dreGroup: "financial_result",
          signedAmount: accessories,
        });
      }
    }

    for (const p of pays) {
      const monthKey = p.competenceDate.toISOString().slice(0, 7);
      const base = Math.max(
        0,
        round2(Number(p.amount) - Number(p.discountAmount ?? 0)),
      );
      if (base > 0) {
        const cat = p.categoryId ? catById.get(p.categoryId) : undefined;
        entries.push({
          monthKey,
          categoryId: cat?.id ?? null,
          categoryCode: cat?.code ?? null,
          categoryName: cat?.name ?? "Despesas operacionais (sem categoria)",
          dreGroup:
            (cat?.dreGroup as FinancialCategoryDreGroup | undefined) ?? "operating_expense",
          signedAmount: -base,
        });
      }

      const payAccessories = round2(
        Number(p.interestAmount ?? 0) + Number(p.fineAmount ?? 0),
      );
      if (payAccessories > 0) {
        entries.push({
          monthKey,
          categoryId: null,
          categoryCode: null,
          categoryName: "Juros e multas pagos",
          dreGroup: "financial_result",
          signedAmount: -payAccessories,
        });
      }
    }
  }

  return buildDreReport({
    from: fromYmd,
    to: toYmd,
    basis,
    costCenterId,
    entries,
  });
}

export async function getDreReport(params: DreQueryParams): Promise<DreReportDTO> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "reports:read")) {
    throw new ForbiddenError();
  }

  return getDreReportForCompanyInternal(ctx.companyId, params);
}
