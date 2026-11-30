import { describe, expect, it } from "vitest";
import {
  addMonthsUtc,
  buildDueDateFromContract,
  buildInstallmentSchedule,
  calculateContractReadjustment,
  computeSettlementOutcome,
  isContractActiveInCompetenceMonth,
  isContractDueByCycle,
  isOverdue,
  parseCompetenceMonth,
} from "./billing";

function utc(y: number, m: number, d: number): Date {
  return new Date(Date.UTC(y, m - 1, d));
}

describe("billing cycles & date helpers", () => {
  it("clamps end-of-month dates when adding months", () => {
    expect(addMonthsUtc(utc(2026, 1, 31), 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonthsUtc(utc(2024, 1, 31), 1).toISOString().slice(0, 10)).toBe("2024-02-29");
    expect(addMonthsUtc(utc(2026, 1, 31), 2).toISOString().slice(0, 10)).toBe("2026-03-31");
  });

  it("clamps contract dueDay to last day of February", () => {
    expect(
      buildDueDateFromContract(parseCompetenceMonth("2026-02"), 31)
        .toISOString()
        .slice(0, 10),
    ).toBe("2026-02-28");
  });

  it("respects autoRenew when endDate has passed", () => {
    const start = utc(2025, 1, 1);
    const end = utc(2025, 12, 31);
    const comp = parseCompetenceMonth("2026-03");

    expect(isContractActiveInCompetenceMonth(start, end, comp, false)).toBe(false);
    expect(isContractActiveInCompetenceMonth(start, end, comp, true)).toBe(true);
  });

  it("evaluates all billing cycles accurately from startDate", () => {
    const start = utc(2026, 1, 15);

    expect(isContractDueByCycle(start, "monthly", parseCompetenceMonth("2026-02"))).toBe(true);
    expect(isContractDueByCycle(start, "monthly", parseCompetenceMonth("2025-12"))).toBe(false);

    expect(isContractDueByCycle(start, "one_time", parseCompetenceMonth("2026-01"))).toBe(true);
    expect(isContractDueByCycle(start, "one_time", parseCompetenceMonth("2026-02"))).toBe(false);

    expect(isContractDueByCycle(start, "quarterly", parseCompetenceMonth("2026-01"))).toBe(true);
    expect(isContractDueByCycle(start, "quarterly", parseCompetenceMonth("2026-02"))).toBe(false);
    expect(isContractDueByCycle(start, "quarterly", parseCompetenceMonth("2026-04"))).toBe(true);

    expect(isContractDueByCycle(start, "semiannual", parseCompetenceMonth("2026-07"))).toBe(true);
    expect(isContractDueByCycle(start, "semiannual", parseCompetenceMonth("2026-06"))).toBe(false);

    expect(isContractDueByCycle(start, "annual", parseCompetenceMonth("2026-01"))).toBe(true);
    expect(isContractDueByCycle(start, "annual", parseCompetenceMonth("2026-07"))).toBe(false);
    expect(isContractDueByCycle(start, "annual", parseCompetenceMonth("2027-01"))).toBe(true);
  });
});

describe("buildInstallmentSchedule", () => {
  it("splits total amount with exact centavo distribution", () => {
    const schedule = buildInstallmentSchedule({
      totalAmount: 100,
      installments: 3,
      mode: "split_total",
      firstCompetenceDate: utc(2026, 1, 1),
      firstDueDate: utc(2026, 1, 31),
      baseDescription: "Consultoria ERP",
    });

    expect(schedule).toHaveLength(3);
    expect(schedule.map((i) => i.amount)).toEqual(["33.34", "33.33", "33.33"]);
    expect(schedule.reduce((acc, i) => acc + i.amountNumber, 0)).toBeCloseTo(100, 2);
    expect(schedule.map((i) => i.dueDate.toISOString().slice(0, 10))).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);
    expect(schedule[0].description).toBe("Consultoria ERP (1/3)");
    expect(schedule[2].installmentNumber).toBe(3);
    expect(schedule[2].installmentTotal).toBe(3);
  });

  it("repeats value per installment when mode is repeat_per_installment", () => {
    const schedule = buildInstallmentSchedule({
      totalAmount: 250.5,
      installments: 2,
      mode: "repeat_per_installment",
      firstCompetenceDate: utc(2026, 4, 1),
      firstDueDate: utc(2026, 4, 10),
      baseDescription: "Implantação",
    });

    expect(schedule.map((i) => i.amount)).toEqual(["250.50", "250.50"]);
    expect(schedule.map((i) => i.competenceDate.toISOString().slice(0, 10))).toEqual([
      "2026-04-01",
      "2026-05-01",
    ]);
  });

  it("omits installment numbering for single charge", () => {
    const [single] = buildInstallmentSchedule({
      totalAmount: 500,
      installments: 1,
      mode: "split_total",
      firstCompetenceDate: utc(2026, 5, 1),
      firstDueDate: utc(2026, 5, 15),
      baseDescription: "Serviço avulso",
    });

    expect(single.installmentNumber).toBeNull();
    expect(single.installmentTotal).toBeNull();
    expect(single.description).toBe("Serviço avulso");
  });
});

describe("computeSettlementOutcome", () => {
  it("handles partial settlement followed by final settlement with interest and fine", () => {
    const first = computeSettlementOutcome({
      nominalAmount: 1000,
      paidNow: 400,
      interestAmount: 0,
      fineAmount: 0,
      discountAmount: 0,
    });

    expect(first.nextStatus).toBe("partially_paid");
    expect(first.nextPaidAmount).toBe(400);
    expect(first.remainingNominalAfter).toBe(600);

    const second = computeSettlementOutcome({
      nominalAmount: 1000,
      previouslyPaid: first.nextPaidAmount,
      previousInterest: first.nextInterestAmount,
      previousFine: first.nextFineAmount,
      previousDiscount: first.nextDiscountAmount,
      paidNow: 630,
      interestAmount: 20,
      fineAmount: 10,
      discountAmount: 0,
    });

    expect(second.nextStatus).toBe("paid");
    expect(second.expectedFullPayoff).toBe(630);
    expect(second.nextPaidAmount).toBe(1030);
    expect(second.nextInterestAmount).toBe(20);
    expect(second.nextFineAmount).toBe(10);
    expect(second.remainingNominalAfter).toBe(0);
  });

  it("marks paid when discount covers remaining balance", () => {
    const outcome = computeSettlementOutcome({
      nominalAmount: 500,
      paidNow: 450,
      discountAmount: 50,
    });

    expect(outcome.nextStatus).toBe("paid");
    expect(outcome.remainingNominalAfter).toBe(0);
  });
});

describe("calculateContractReadjustment & isOverdue", () => {
  it("computes newAmount from percentage and percentage from newAmount", () => {
    const byPct = calculateContractReadjustment({
      previousAmount: 1000,
      percentApplied: 4.5,
    });
    expect(byPct.newAmount).toBe(1045);
    expect(byPct.percentApplied).toBe(4.5);

    const byVal = calculateContractReadjustment({
      previousAmount: 1000,
      newAmount: 1125,
    });
    expect(byVal.newAmount).toBe(1125);
    expect(byVal.percentApplied).toBe(12.5);
  });

  it("treats both pending and partially_paid past dueDate as overdue", () => {
    const today = utc(2026, 6, 10);
    expect(isOverdue("pending", utc(2026, 6, 9), today)).toBe(true);
    expect(isOverdue("partially_paid", utc(2026, 6, 9), today)).toBe(true);
    expect(isOverdue("partially_paid", utc(2026, 6, 10), today)).toBe(false);
    expect(isOverdue("paid", utc(2026, 6, 1), today)).toBe(false);
    expect(isOverdue("canceled", utc(2026, 6, 1), today)).toBe(false);
  });
});
