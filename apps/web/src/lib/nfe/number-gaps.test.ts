import { describe, expect, it } from "vitest";

import { detectNfeNumberGaps } from "./number-gaps";

describe("NF-e number gap detection", () => {
  it("groups discarded and skipped gaps while ignoring already inutilized ranges", () => {
    const gaps = detectNfeNumberGaps({
      invoices: [
        { number: 1, status: "authorized" },
        { number: 2, status: "discarded" },
        { number: 3, status: "discarded" },
        { number: 4, status: "authorized" },
        { number: 7, status: "authorized" },
        { number: 9, status: "authorized" },
      ],
      inutilizations: [{ startNumber: 5, endNumber: 6, status: "authorized" }],
    });

    expect(gaps).toEqual([
      { startNumber: 2, endNumber: 3, count: 2, reason: "discarded" },
      { startNumber: 8, endNumber: 8, count: 1, reason: "skipped" },
    ]);
  });
});
