import { describe, expect, it } from "vitest";

import {
  computeNextPreventiveRunDate,
  formatUtcDateToYmd,
  isPreventivePlanDue,
  parseYmdToUtcDate,
} from "./preventive-schedule";

describe("preventive schedule calculations", () => {
  it("computes next run dates accurately across all frequencies", () => {
    const start = parseYmdToUtcDate("2026-01-10");
    expect(formatUtcDateToYmd(computeNextPreventiveRunDate(start, "monthly", 10))).toBe(
      "2026-02-10",
    );
    expect(formatUtcDateToYmd(computeNextPreventiveRunDate(start, "bimonthly", 15))).toBe(
      "2026-03-15",
    );
    expect(formatUtcDateToYmd(computeNextPreventiveRunDate(start, "quarterly", 28))).toBe(
      "2026-04-28",
    );
    expect(formatUtcDateToYmd(computeNextPreventiveRunDate(start, "semiannual", 31))).toBe(
      "2026-07-28",
    );
    expect(formatUtcDateToYmd(computeNextPreventiveRunDate(start, "annual", 5))).toBe(
      "2027-01-05",
    );
  });

  it("respects leadDays window and enforces idempotency via lastRunDate", () => {
    const nextRunDate = parseYmdToUtcDate("2026-05-10");

    // 6 dias antes com leadDays=5 -> ainda não venceu
    expect(
      isPreventivePlanDue({
        active: true,
        nextRunDate,
        lastRunDate: null,
        leadDays: 5,
        todayUtc: parseYmdToUtcDate("2026-05-04"),
      }),
    ).toBe(false);

    // 5 dias antes com leadDays=5 -> deve gerar
    expect(
      isPreventivePlanDue({
        active: true,
        nextRunDate,
        lastRunDate: null,
        leadDays: 5,
        todayUtc: parseYmdToUtcDate("2026-05-05"),
      }),
    ).toBe(true);

    // Já gerada para esta data -> idempotente (false)
    expect(
      isPreventivePlanDue({
        active: true,
        nextRunDate,
        lastRunDate: parseYmdToUtcDate("2026-05-10"),
        leadDays: 5,
        todayUtc: parseYmdToUtcDate("2026-05-10"),
      }),
    ).toBe(false);

    // Plano inativo -> false
    expect(
      isPreventivePlanDue({
        active: false,
        nextRunDate,
        lastRunDate: null,
        leadDays: 5,
        todayUtc: parseYmdToUtcDate("2026-05-10"),
      }),
    ).toBe(false);
  });
});
