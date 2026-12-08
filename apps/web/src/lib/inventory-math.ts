import type { StockMovementType } from "@facila/shared";

export function computeMovementDelta(
  movementType: StockMovementType,
  quantity: number,
  adjustmentDirection?: "in" | "out",
): number {
  const abs = Math.abs(quantity);
  switch (movementType) {
    case "in_purchase":
    case "in_return":
    case "transfer_in":
    case "rma_in":
      return abs;
    case "out_sale":
    case "out_service_order":
    case "transfer_out":
    case "rma_out":
      return -abs;
    case "adjustment":
      return adjustmentDirection === "out" ? -abs : abs;
  }
}

export function computeNextBalance(currentQuantity: number, delta: number): number {
  return Number((currentQuantity + delta).toFixed(4));
}

export function splitInstallmentAmounts(totalAmount: number, installmentsCount: number): number[] {
  const count = Math.max(1, Math.floor(installmentsCount));
  const totalCents = Math.round(totalAmount * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainder = totalCents - baseCents * count;

  return Array.from({ length: count }, (_, idx) => {
    const cents = idx === 0 ? baseCents + remainder : baseCents;
    return Number((cents / 100).toFixed(2));
  });
}

export function addMonthsToYmd(ymd: string, monthsToAdd: number): Date {
  const [yearStr, monthStr, dayStr] = ymd.split("-");
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const day = Number(dayStr);

  const targetMonthTotal = monthIndex + monthsToAdd;
  const targetYear = year + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay));
}

export function computeSalesOrderTotals(params: {
  items: Array<{ quantity: number; unitPrice: number; discount: number }>;
  freightAmount: number;
  insuranceAmount: number;
  discountAmount: number;
  otherAmount: number;
}) {
  const itemTotals = params.items.map((item) => {
    const lineGross = item.quantity * item.unitPrice;
    const lineNet = Math.max(0, Number((lineGross - item.discount).toFixed(2)));
    return lineNet;
  });

  const totalProductsAmount = Number(
    itemTotals.reduce((acc, v) => acc + v, 0).toFixed(2),
  );
  const totalOrderAmount = Math.max(
    0,
    Number(
      (
        totalProductsAmount +
        params.freightAmount +
        params.insuranceAmount +
        params.otherAmount -
        params.discountAmount
      ).toFixed(2),
    ),
  );

  return { itemTotals, totalProductsAmount, totalOrderAmount };
}
