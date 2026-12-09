import { describe, expect, it } from "vitest";

import {
  buildNfeAccessKey,
  computeNfeCheckDigit,
  formatDhEmiForUf,
  formatNfeAccessKeyGroups,
  generateSafeCNf,
  parseNfeAccessKey,
} from "./access-key";

describe("NF-e 4.00 access key & dhEmi", () => {
  it("formats dhEmi in issuer UF local timezone so late-night BRT never flips UTC month", () => {
    // 2026-11-30 22:30 BRT = 2026-12-01 01:30 UTC
    const date = new Date("2026-12-01T01:30:00.000Z");
    const dhEmiEs = formatDhEmiForUf(date, "ES");
    expect(dhEmiEs).toBe("2026-11-30T22:30:00-03:00");

    const { accessKey } = buildNfeAccessKey({
      ufOrIbge: "ES",
      dhEmi: dhEmiEs,
      cnpj: "12.345.678/0001-99",
      series: 1,
      number: 42,
      cNf: "48291736",
    });

    expect(accessKey).toHaveLength(44);
    expect(accessKey.slice(0, 6)).toBe("322611"); // 32 (ES) + 2611 (Nov/26)
    const parsed = parseNfeAccessKey(accessKey);
    expect(parsed).toMatchObject({
      cUF: "32",
      aamm: "2611",
      cnpj: "12345678000199",
      model: "55",
      series: 1,
      number: 42,
      tpEmis: 1,
      cNf: "48291736",
    });
  });

  it("computes valid Mod-11 check digit including alphanumeric CNPJ support (NT 2026.004)", () => {
    const dv = computeNfeCheckDigit("3526051234567800019555001000000001148291736");
    expect(dv).toMatch(/^\d$/);

    const alphaKey = "35260512ABC67800019555001000000001148291736";
    const alphaDv = computeNfeCheckDigit(alphaKey);
    expect(alphaDv).toMatch(/^\d$/);
    expect(parseNfeAccessKey(`${alphaKey}${alphaDv}`)?.cnpj).toBe("12ABC678000195");
  });

  it("generates safe non-trivial cNF and formats 4-digit groups", () => {
    const cNf = generateSafeCNf(12345);
    expect(cNf).toMatch(/^\d{8}$/);
    expect(cNf).not.toBe("00012345");
    expect(formatNfeAccessKeyGroups("123456789012")).toBe("1234 5678 9012");
  });
});
