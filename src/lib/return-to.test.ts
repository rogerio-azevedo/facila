import { describe, expect, it } from "vitest";

import { appendReturnTo, resolveReturnTo, sanitizeReturnTo } from "@/lib/return-to";

describe("return-to", () => {
  it("accepts internal relative paths with query strings and hashes", () => {
    expect(sanitizeReturnTo("/clients")).toBe("/clients");
    expect(sanitizeReturnTo("/clients/123")).toBe("/clients/123");
    expect(sanitizeReturnTo("/clients?page=2&q=solar")).toBe("/clients?page=2&q=solar");
    expect(sanitizeReturnTo("/clients/123#contratos")).toBe("/clients/123#contratos");
    expect(sanitizeReturnTo("  /contracts?status=active  ")).toBe("/contracts?status=active");
  });

  it("rejects open redirects, non-strings, and malformed values", () => {
    expect(sanitizeReturnTo(undefined)).toBeUndefined();
    expect(sanitizeReturnTo(null)).toBeUndefined();
    expect(sanitizeReturnTo(["/clients"])).toBeUndefined();
    expect(sanitizeReturnTo("")).toBeUndefined();
    expect(sanitizeReturnTo("   ")).toBeUndefined();
    expect(sanitizeReturnTo("https://evil.com")).toBeUndefined();
    expect(sanitizeReturnTo("http://evil.com/clients")).toBeUndefined();
    expect(sanitizeReturnTo("//evil.com/clients")).toBeUndefined();
    expect(sanitizeReturnTo("/\\evil.com")).toBeUndefined();
    expect(sanitizeReturnTo("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeReturnTo("clients/123")).toBeUndefined();
    expect(sanitizeReturnTo("/clients\nLocation: https://evil.com")).toBeUndefined();
    expect(sanitizeReturnTo(`/${"a".repeat(600)}`)).toBeUndefined();
  });

  it("falls back when returnTo is absent or invalid", () => {
    expect(resolveReturnTo(undefined, "/contracts")).toBe("/contracts");
    expect(resolveReturnTo("https://evil.com", "/contracts")).toBe("/contracts");
    expect(resolveReturnTo("/clients/123", "/contracts")).toBe("/clients/123");
  });

  it("appends returnTo cleanly onto paths with or without existing query params", () => {
    expect(appendReturnTo("/contracts/c1", "/clients/u1")).toBe(
      "/contracts/c1?returnTo=%2Fclients%2Fu1",
    );
    expect(appendReturnTo("/contracts/new?clientId=u1", "/clients/u1")).toBe(
      "/contracts/new?clientId=u1&returnTo=%2Fclients%2Fu1",
    );
    expect(appendReturnTo("/contracts/c1", undefined)).toBe("/contracts/c1");
    expect(appendReturnTo("/contracts/c1", "https://evil.com")).toBe("/contracts/c1");
  });

  it("preserves 2-level nested returnTo round-trip (clients list -> client -> contract)", () => {
    const clientHref = appendReturnTo("/clients/u1", "/clients?page=3&q=solar");
    expect(clientHref).toBe("/clients/u1?returnTo=%2Fclients%3Fpage%3D3%26q%3Dsolar");

    const contractHref = appendReturnTo("/contracts/c1", clientHref);
    const contractUrl = new URL(contractHref, "http://localhost");
    const contractBackHref = resolveReturnTo(
      contractUrl.searchParams.get("returnTo"),
      "/contracts",
    );
    expect(contractBackHref).toBe(clientHref);

    const clientUrl = new URL(contractBackHref, "http://localhost");
    const clientBackHref = resolveReturnTo(clientUrl.searchParams.get("returnTo"), "/clients");
    expect(clientBackHref).toBe("/clients?page=3&q=solar");
  });

  it("strips nested returnTo when URL grows excessively long", () => {
    const longNested = `/clients/u1?returnTo=${encodeURIComponent(`/clients?q=${"x".repeat(340)}`)}`;
    const result = appendReturnTo("/contracts/c1", longNested);
    const parsed = new URL(result, "http://localhost");
    expect(parsed.searchParams.get("returnTo")).toBe("/clients/u1");
  });
});
