export type NfeNumberGapRange = {
  startNumber: number;
  endNumber: number;
  count: number;
  reason: "discarded" | "skipped";
};

/**
 * Detecta faixas de números pulados ou descartados que ainda não foram inutilizados na SEFAZ.
 */
export function detectNfeNumberGaps(params: {
  invoices: Array<{ number: number; status: string }>;
  inutilizations: Array<{ startNumber: number; endNumber: number; status: string }>;
}): NfeNumberGapRange[] {
  if (params.invoices.length === 0) return [];

  const covered = new Set<number>();
  const discardedNums = new Set<number>();
  let minNum = Number.MAX_SAFE_INTEGER;
  let maxNum = 0;

  for (const inv of params.invoices) {
    if (inv.number < minNum) minNum = inv.number;
    if (inv.number > maxNum) maxNum = inv.number;
    if (inv.status === "discarded") {
      discardedNums.add(inv.number);
    } else {
      covered.add(inv.number);
    }
  }

  for (const inut of params.inutilizations) {
    if (inut.status !== "authorized") continue;
    for (let n = inut.startNumber; n <= inut.endNumber; n++) {
      covered.add(n);
      discardedNums.delete(n);
    }
  }

  const missing: Array<{ num: number; reason: "discarded" | "skipped" }> = [];
  for (let n = minNum; n <= maxNum; n++) {
    if (covered.has(n)) continue;
    missing.push({
      num: n,
      reason: discardedNums.has(n) ? "discarded" : "skipped",
    });
  }

  const ranges: NfeNumberGapRange[] = [];
  for (const entry of missing) {
    const last = ranges[ranges.length - 1];
    if (last && entry.num === last.endNumber + 1 && entry.reason === last.reason) {
      last.endNumber = entry.num;
      last.count += 1;
    } else {
      ranges.push({
        startNumber: entry.num,
        endNumber: entry.num,
        count: 1,
        reason: entry.reason,
      });
    }
  }

  return ranges;
}
