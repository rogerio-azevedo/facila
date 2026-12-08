import { describe, expect, it } from "vitest";

import {
  addMonthsToYmd,
  computeMovementDelta,
  computeNextBalance,
  computeSalesOrderTotals,
  splitInstallmentAmounts,
} from "./inventory-math";

describe("inventory-math helpers", () => {
  it("computes signed deltas for stock movements", () => {
    expect(computeMovementDelta("in_purchase", 10)).toBe(10);
    expect(computeMovementDelta("out_sale", 3)).toBe(-3);
    expect(computeMovementDelta("out_service_order", 2.5)).toBe(-2.5);
    expect(computeMovementDelta("transfer_out", 4)).toBe(-4);
    expect(computeMovementDelta("transfer_in", 4)).toBe(4);
    expect(computeMovementDelta("adjustment", 5, "in")).toBe(5);
    expect(computeMovementDelta("adjustment", 5, "out")).toBe(-5);
  });

  it("computes exact balances without floating point drift", () => {
    expect(computeNextBalance(0.1, 0.2)).toBe(0.3);
    expect(computeNextBalance(10, -2.5)).toBe(7.5);
  });

  it("splits installments preserving exact cent total", () => {
    const parts = splitInstallmentAmounts(100, 3);
    expect(parts).toEqual([33.34, 33.33, 33.33]);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 2);
  });

  it("clamps month overflow safely when generating due dates", () => {
    expect(addMonthsToYmd("2026-01-31", 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonthsToYmd("2026-01-31", 2).toISOString().slice(0, 10)).toBe("2026-03-31");
  });

  it("computes sales order totals cleanly", () => {
    const totals = computeSalesOrderTotals({
      items: [
        { quantity: 2, unitPrice: 150, discount: 10 },
        { quantity: 1, unitPrice: 80, discount: 0 },
      ],
      freightAmount: 25,
      insuranceAmount: 0,
      discountAmount: 15,
      otherAmount: 0,
    });
    expect(totals.itemTotals).toEqual([290, 80]);
    expect(totals.totalProductsAmount).toBe(370);
    expect(totals.totalOrderAmount).toBe(380);
  });
});
