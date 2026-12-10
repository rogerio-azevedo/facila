import { canTransitionServiceOrder, COMPANY_ROLES } from "@facila/shared";
import { describe, expect, it } from "vitest";

describe("@facila/shared workspace integration", () => {
  it("resolves shared enums and service order transitions inside @facila/web", () => {
    expect(COMPANY_ROLES).toEqual(["admin", "member", "sales", "technician"]);
    expect(canTransitionServiceOrder("open", "quote_pending")).toBe(true);
    expect(canTransitionServiceOrder("invoiced", "open")).toBe(false);
  });
});
