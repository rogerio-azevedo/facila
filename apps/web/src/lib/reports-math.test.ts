import { describe, expect, it } from "vitest";

import {
  buildCashFlowSeries,
  buildDreCsv,
  buildDreReport,
  computeAgingBucket,
  computeMonthlyNormalizedAmount,
  daysLateBetweenYmd,
} from "./reports-math";

describe("reports-math", () => {
  it("normaliza MRR corretamente para todos os ciclos de cobrança", () => {
    expect(computeMonthlyNormalizedAmount(1200, "monthly")).toBe(1200);
    expect(computeMonthlyNormalizedAmount(3000, "quarterly")).toBe(1000);
    expect(computeMonthlyNormalizedAmount(6000, "semiannual")).toBe(1000);
    expect(computeMonthlyNormalizedAmount(12000, "annual")).toBe(1000);
    expect(computeMonthlyNormalizedAmount(5000, "one_time")).toBe(0);
  });

  it("classifica corretamente faixas de aging de inadimplência", () => {
    expect(daysLateBetweenYmd("2026-04-10", "2026-04-20")).toBe(10);
    expect(computeAgingBucket(1)).toBe("1-15");
    expect(computeAgingBucket(15)).toBe("1-15");
    expect(computeAgingBucket(16)).toBe("16-30");
    expect(computeAgingBucket(45)).toBe("31-60");
    expect(computeAgingBucket(90)).toBe("60+");
  });

  it("calcula DRE em cascata de 7 grupos com Análise Vertical e matriz mensal", () => {
    const dre = buildDreReport({
      from: "2026-01-01",
      to: "2026-02-28",
      basis: "accrual",
      costCenterId: null,
      entries: [
        {
          monthKey: "2026-01",
          categoryId: "cat-rev",
          categoryCode: "1.01",
          categoryName: "Receita de Serviços",
          dreGroup: "gross_revenue",
          signedAmount: 10000,
        },
        {
          monthKey: "2026-02",
          categoryId: "cat-rev",
          categoryCode: "1.01",
          categoryName: "Receita de Serviços",
          dreGroup: "gross_revenue",
          signedAmount: 10000,
        },
        {
          monthKey: "2026-01",
          categoryId: "cat-ded",
          categoryCode: "2.01",
          categoryName: "ISS / Impostos sobre Vendas",
          dreGroup: "deductions",
          signedAmount: -1000,
        },
        {
          monthKey: "2026-01",
          categoryId: "cat-csp",
          categoryCode: "3.01",
          categoryName: "Infraestrutura Cloud",
          dreGroup: "direct_cost",
          signedAmount: -3000,
        },
        {
          monthKey: "2026-02",
          categoryId: "cat-opex",
          categoryCode: "4.01",
          categoryName: "Folha e Salários",
          dreGroup: "operating_expense",
          signedAmount: -6000,
        },
        {
          monthKey: "2026-02",
          categoryId: "cat-fin",
          categoryCode: "5.01",
          categoryName: "Juros Recebidos",
          dreGroup: "financial_result",
          signedAmount: 200,
        },
        {
          monthKey: "2026-02",
          categoryId: "cat-tax",
          categoryCode: "6.01",
          categoryName: "IRPJ / CSLL",
          dreGroup: "taxes",
          signedAmount: -1200,
        },
        {
          monthKey: "2026-02",
          categoryId: "cat-dist",
          categoryCode: "7.01",
          categoryName: "Distribuição de Lucros",
          dreGroup: "distribution",
          signedAmount: -2000,
        },
      ],
    });

    expect(dre.months).toEqual(["2026-01", "2026-02"]);
    expect(dre.totals).toEqual({
      grossRevenue: 20000,
      deductions: -1000,
      netRevenue: 19000,
      directCost: -3000,
      grossMargin: 16000,
      operatingExpense: -6000,
      ebitda: 10000,
      financialResult: 200,
      operatingResult: 10200,
      taxes: -1200,
      netProfit: 9000,
      distribution: -2000,
      finalResult: 7000,
    });

    expect(dre.verticalAnalysis.grossRevenue).toBe(100);
    expect(dre.verticalAnalysis.ebitda).toBe(50);
    expect(dre.verticalAnalysis.netProfit).toBe(45);
    expect(dre.totalsByMonth["2026-01"]?.grossMargin).toBe(6000);
    expect(dre.totalsByMonth["2026-02"]?.netProfit).toBe(3000);

    const csv = buildDreCsv(dre);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Receita de Serviços");
    expect(csv).toContain("(=) EBITDA");
  });

  it("projeta fluxo de caixa acumulado combinando realizado e projetado", () => {
    const series = buildCashFlowSeries({
      from: "2026-04-01",
      to: "2026-05-31",
      openingBalanceBeforePeriod: 5000,
      realizedByMonth: {
        "2026-04": { inflow: 8000, outflow: 3000 },
      },
      projectedInByMonth: {
        "2026-04": 2000,
        "2026-05": 10000,
      },
      projectedOutByMonth: {
        "2026-05": 4500,
      },
    });

    expect(series).toHaveLength(2);
    expect(series[0]).toMatchObject({
      month: "2026-04",
      realizedNet: 5000,
      projectedNet: 2000,
      totalNet: 7000,
      cumulativeBalance: 12000,
    });
    expect(series[1]).toMatchObject({
      month: "2026-05",
      realizedNet: 0,
      projectedNet: 5500,
      totalNet: 5500,
      cumulativeBalance: 17500,
    });
  });
});
