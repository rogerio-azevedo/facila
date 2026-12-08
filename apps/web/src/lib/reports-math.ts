import type { FinancialCategoryDreGroup } from "@/schemas/financial-categories";

export const DRE_GROUP_ORDER: FinancialCategoryDreGroup[] = [
  "gross_revenue",
  "deductions",
  "direct_cost",
  "operating_expense",
  "financial_result",
  "taxes",
  "distribution",
];

export const DRE_GROUP_LABELS: Record<FinancialCategoryDreGroup, string> = {
  gross_revenue: "1. Receita Bruta",
  deductions: "2. Deduções da Receita",
  direct_cost: "3. Custos Diretos (CSP)",
  operating_expense: "4. Despesas Operacionais",
  financial_result: "5. Resultado Financeiro",
  taxes: "6. Impostos sobre o Lucro",
  distribution: "7. Distribuição de Lucros",
};

export type AgingBucketKey = "1-15" | "16-30" | "31-60" | "60+";

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Normaliza o valor de um contrato recorrente para base mensal (MRR).
 */
export function computeMonthlyNormalizedAmount(amount: number, billingCycle: string): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  switch (billingCycle) {
    case "monthly":
      return round2(amount);
    case "quarterly":
      return round2(amount / 3);
    case "semiannual":
      return round2(amount / 6);
    case "annual":
      return round2(amount / 12);
    default:
      return 0;
  }
}

export function computeAgingBucket(daysLate: number): AgingBucketKey {
  if (daysLate <= 15) return "1-15";
  if (daysLate <= 30) return "16-30";
  if (daysLate <= 60) return "31-60";
  return "60+";
}

export function daysLateBetweenYmd(dueDateYmd: string, todayYmd: string): number {
  const dueMs = Date.parse(`${dueDateYmd}T00:00:00.000Z`);
  const todayMs = Date.parse(`${todayYmd}T00:00:00.000Z`);
  if (!Number.isFinite(dueMs) || !Number.isFinite(todayMs)) return 0;
  return Math.max(0, Math.round((todayMs - dueMs) / 86_400_000));
}

export type DreEntryInput = {
  monthKey: string; // "YYYY-MM"
  categoryId: string | null;
  categoryCode: string | null;
  categoryName: string;
  dreGroup: FinancialCategoryDreGroup;
  signedAmount: number;
};

export type DreLineDTO = {
  key: string;
  categoryId: string | null;
  code: string | null;
  name: string;
  dreGroup: FinancialCategoryDreGroup;
  total: number;
  verticalPercent: number | null;
  byMonth: Record<string, number>;
};

export type DreCascadeTotals = {
  grossRevenue: number;
  deductions: number;
  netRevenue: number;
  directCost: number;
  grossMargin: number;
  operatingExpense: number;
  ebitda: number;
  financialResult: number;
  operatingResult: number;
  taxes: number;
  netProfit: number;
  distribution: number;
  finalResult: number;
};

export type DreReportDTO = {
  from: string;
  to: string;
  basis: "accrual" | "cash";
  costCenterId: string | null;
  months: string[];
  totals: DreCascadeTotals;
  totalsByMonth: Record<string, DreCascadeTotals>;
  verticalAnalysis: Record<keyof DreCascadeTotals, number | null>;
  lines: DreLineDTO[];
};

export function enumerateMonthsBetween(fromYmd: string, toYmd: string): string[] {
  const startYear = Number(fromYmd.slice(0, 4));
  const startMonth = Number(fromYmd.slice(5, 7));
  const endYear = Number(toYmd.slice(0, 4));
  const endMonth = Number(toYmd.slice(5, 7));

  if (
    !Number.isFinite(startYear) ||
    !Number.isFinite(startMonth) ||
    !Number.isFinite(endYear) ||
    !Number.isFinite(endMonth)
  ) {
    return [];
  }

  const months: string[] = [];
  let y = startYear;
  let m = startMonth;
  let guard = 0;

  while ((y < endYear || (y === endYear && m <= endMonth)) && guard < 36) {
    months.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }

  return months;
}

function buildCascadeFromGroups(groups: Record<FinancialCategoryDreGroup, number>): DreCascadeTotals {
  const grossRevenue = round2(groups.gross_revenue);
  const deductions = round2(groups.deductions);
  const netRevenue = round2(grossRevenue + deductions);
  const directCost = round2(groups.direct_cost);
  const grossMargin = round2(netRevenue + directCost);
  const operatingExpense = round2(groups.operating_expense);
  const ebitda = round2(grossMargin + operatingExpense);
  const financialResult = round2(groups.financial_result);
  const operatingResult = round2(ebitda + financialResult);
  const taxes = round2(groups.taxes);
  const netProfit = round2(operatingResult + taxes);
  const distribution = round2(groups.distribution);
  const finalResult = round2(netProfit + distribution);

  return {
    grossRevenue,
    deductions,
    netRevenue,
    directCost,
    grossMargin,
    operatingExpense,
    ebitda,
    financialResult,
    operatingResult,
    taxes,
    netProfit,
    distribution,
    finalResult,
  };
}

function createEmptyGroupTotals(): Record<FinancialCategoryDreGroup, number> {
  return {
    gross_revenue: 0,
    deductions: 0,
    direct_cost: 0,
    operating_expense: 0,
    financial_result: 0,
    taxes: 0,
    distribution: 0,
  };
}

function computeVerticalPct(value: number, base: number): number | null {
  if (!Number.isFinite(base) || Math.abs(base) < 0.005) return null;
  return round2((value / base) * 100);
}

/**
 * Monta o DRE Gerencial completo (cascata 7 grupos, Análise Vertical % e Matriz Mensal)
 * a partir dos lançamentos normalizados.
 */
export function buildDreReport(params: {
  from: string;
  to: string;
  basis: "accrual" | "cash";
  costCenterId: string | null;
  entries: DreEntryInput[];
}): DreReportDTO {
  const monthsSet = new Set(enumerateMonthsBetween(params.from, params.to));
  for (const entry of params.entries) {
    if (entry.monthKey) monthsSet.add(entry.monthKey);
  }
  const months = [...monthsSet].sort();

  const totalGroups = createEmptyGroupTotals();
  const monthGroups: Record<string, Record<FinancialCategoryDreGroup, number>> = {};
  for (const month of months) {
    monthGroups[month] = createEmptyGroupTotals();
  }

  const lineMap = new Map<
    string,
    {
      key: string;
      categoryId: string | null;
      code: string | null;
      name: string;
      dreGroup: FinancialCategoryDreGroup;
      total: number;
      byMonth: Record<string, number>;
    }
  >();

  for (const entry of params.entries) {
    const val = round2(entry.signedAmount);
    if (val === 0) continue;

    totalGroups[entry.dreGroup] = round2(totalGroups[entry.dreGroup] + val);
    if (!monthGroups[entry.monthKey]) {
      monthGroups[entry.monthKey] = createEmptyGroupTotals();
    }
    monthGroups[entry.monthKey]![entry.dreGroup] = round2(
      monthGroups[entry.monthKey]![entry.dreGroup] + val,
    );

    const key = `${entry.dreGroup}|${entry.categoryId ?? entry.categoryName}`;
    let line = lineMap.get(key);
    if (!line) {
      line = {
        key,
        categoryId: entry.categoryId,
        code: entry.categoryCode,
        name: entry.categoryName,
        dreGroup: entry.dreGroup,
        total: 0,
        byMonth: {},
      };
      lineMap.set(key, line);
    }

    line.total = round2(line.total + val);
    line.byMonth[entry.monthKey] = round2((line.byMonth[entry.monthKey] ?? 0) + val);
  }

  const totals = buildCascadeFromGroups(totalGroups);
  const totalsByMonth: Record<string, DreCascadeTotals> = {};
  for (const month of months) {
    totalsByMonth[month] = buildCascadeFromGroups(
      monthGroups[month] ?? createEmptyGroupTotals(),
    );
  }

  const avBase = totals.grossRevenue !== 0 ? totals.grossRevenue : totals.netRevenue;
  const verticalAnalysis: Record<keyof DreCascadeTotals, number | null> = {
    grossRevenue: computeVerticalPct(totals.grossRevenue, avBase),
    deductions: computeVerticalPct(totals.deductions, avBase),
    netRevenue: computeVerticalPct(totals.netRevenue, avBase),
    directCost: computeVerticalPct(totals.directCost, avBase),
    grossMargin: computeVerticalPct(totals.grossMargin, avBase),
    operatingExpense: computeVerticalPct(totals.operatingExpense, avBase),
    ebitda: computeVerticalPct(totals.ebitda, avBase),
    financialResult: computeVerticalPct(totals.financialResult, avBase),
    operatingResult: computeVerticalPct(totals.operatingResult, avBase),
    taxes: computeVerticalPct(totals.taxes, avBase),
    netProfit: computeVerticalPct(totals.netProfit, avBase),
    distribution: computeVerticalPct(totals.distribution, avBase),
    finalResult: computeVerticalPct(totals.finalResult, avBase),
  };

  const groupIndex = new Map(DRE_GROUP_ORDER.map((g, idx) => [g, idx]));

  const lines: DreLineDTO[] = [...lineMap.values()]
    .map((line) => ({
      ...line,
      verticalPercent: computeVerticalPct(line.total, avBase),
    }))
    .sort((a, b) => {
      const gDiff = (groupIndex.get(a.dreGroup) ?? 99) - (groupIndex.get(b.dreGroup) ?? 99);
      if (gDiff !== 0) return gDiff;
      return (a.code ?? a.name).localeCompare(b.code ?? b.name, "pt-BR");
    });

  return {
    from: params.from,
    to: params.to,
    basis: params.basis,
    costCenterId: params.costCenterId,
    months,
    totals,
    totalsByMonth,
    verticalAnalysis,
    lines,
  };
}

export type CashFlowMonthRow = {
  month: string;
  realizedInflow: number;
  realizedOutflow: number;
  realizedNet: number;
  projectedInflow: number;
  projectedOutflow: number;
  projectedNet: number;
  totalNet: number;
  cumulativeBalance: number;
};

export function buildCashFlowSeries(params: {
  from: string;
  to: string;
  openingBalanceBeforePeriod: number;
  realizedByMonth: Record<string, { inflow: number; outflow: number }>;
  projectedInByMonth: Record<string, number>;
  projectedOutByMonth: Record<string, number>;
}): CashFlowMonthRow[] {
  const monthsSet = new Set([
    ...enumerateMonthsBetween(params.from, params.to),
    ...Object.keys(params.realizedByMonth),
    ...Object.keys(params.projectedInByMonth),
    ...Object.keys(params.projectedOutByMonth),
  ]);
  const months = [...monthsSet].sort();

  let runningBalance = round2(params.openingBalanceBeforePeriod);

  return months.map((month) => {
    const realized = params.realizedByMonth[month];
    const realizedInflow = round2(realized?.inflow ?? 0);
    const realizedOutflow = round2(realized?.outflow ?? 0);
    const realizedNet = round2(realizedInflow - realizedOutflow);

    const projectedInflow = round2(params.projectedInByMonth[month] ?? 0);
    const projectedOutflow = round2(params.projectedOutByMonth[month] ?? 0);
    const projectedNet = round2(projectedInflow - projectedOutflow);

    const totalNet = round2(realizedNet + projectedNet);
    runningBalance = round2(runningBalance + totalNet);

    return {
      month,
      realizedInflow,
      realizedOutflow,
      realizedNet,
      projectedInflow,
      projectedOutflow,
      projectedNet,
      totalNet,
      cumulativeBalance: runningBalance,
    };
  });
}

export function escapeCsvCell(value: unknown): string {
  const str =
    value === null || value === undefined
      ? ""
      : value instanceof Date
        ? value.toISOString().slice(0, 10)
        : typeof value === "string" || typeof value === "number" || typeof value === "boolean"
          ? String(value)
          : JSON.stringify(value);

  if (str.includes(";") || str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvWithBom(headers: string[], rows: unknown[][], delimiter = ";"): string {
  const lines = [
    headers.map(escapeCsvCell).join(delimiter),
    ...rows.map((row) => row.map(escapeCsvCell).join(delimiter)),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildDreCsv(report: DreReportDTO): string {
  const headers = [
    "Grupo DRE",
    "Codigo",
    "Categoria",
    ...report.months,
    "Total Periodo",
    "AV (%)",
  ];

  const rows: unknown[][] = [];

  for (const group of DRE_GROUP_ORDER) {
    const groupLines = report.lines.filter((l) => l.dreGroup === group);
    for (const line of groupLines) {
      rows.push([
        DRE_GROUP_LABELS[group],
        line.code ?? "",
        line.name,
        ...report.months.map((m) => (line.byMonth[m] ?? 0).toFixed(2)),
        line.total.toFixed(2),
        line.verticalPercent !== null ? `${line.verticalPercent.toFixed(2)}%` : "",
      ]);
    }
  }

  const pushSubtotal = (label: string, key: keyof DreCascadeTotals) => {
    const av = report.verticalAnalysis[key];
    rows.push([
      "SUBTOTAL",
      "",
      label,
      ...report.months.map((m) => (report.totalsByMonth[m]?.[key] ?? 0).toFixed(2)),
      report.totals[key].toFixed(2),
      av !== null ? `${av.toFixed(2)}%` : "",
    ]);
  };

  pushSubtotal("(=) Receita Líquida", "netRevenue");
  pushSubtotal("(=) Margem Bruta", "grossMargin");
  pushSubtotal("(=) EBITDA", "ebitda");
  pushSubtotal("(=) Resultado Operacional", "operatingResult");
  pushSubtotal("(=) Lucro Líquido", "netProfit");
  pushSubtotal("(=) Resultado Final", "finalResult");

  return buildCsvWithBom(headers, rows);
}

export function formatMonthShortPt(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  const names = [
    "Jan",
    "Fev",
    "Mar",
    "Abr",
    "Mai",
    "Jun",
    "Jul",
    "Ago",
    "Set",
    "Out",
    "Nov",
    "Dez",
  ];
  const idx = Number(m) - 1;
  if (idx < 0 || idx > 11 || !y) return monthKey;
  return `${names[idx]}/${y.slice(2)}`;
}
