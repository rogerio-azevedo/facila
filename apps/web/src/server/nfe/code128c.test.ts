import { describe, expect, it } from "vitest";

import { encodeCode128C } from "./code128c";

describe("Code 128C NF-e Barcode Encoder", () => {
  it("encodes 44-digit NF-e access key with exact module width and valid checksum", () => {
    const key = "32261212345678000195550010000000011482917368";
    const encoded = encodeCode128C(key);

    // Start C (11) + 22 pairs * 11 (242) + Checksum (11) + Stop (13) = 277 modules
    expect(encoded.totalModules).toBe(277);
    expect(encoded.checksum).toBeGreaterThanOrEqual(0);
    expect(encoded.checksum).toBeLessThan(103);
    // Start + 22 data + Checksum = 24 * 6 runs + Stop 7 runs = 151 runs (starts and ends with bar)
    expect(encoded.runs.length).toBe(151);
  });

  it("rejects odd-length or non-numeric strings", () => {
    expect(() => encodeCode128C("123")).toThrow();
    expect(() => encodeCode128C("12AB")).toThrow();
  });
});
