import { describe, expect, it } from "vitest";

import type { AppContext } from "@/server/dal/context";
import { can } from "@/server/policies";

describe("policies: issuers:credentials", () => {
  const adminCtx: AppContext = {
    kind: "company",
    userId: "user-admin",
    companyId: "company-1",
    role: "admin",
    isActingAs: false,
  };

  const superAdminCompanyCtx: AppContext = {
    kind: "company",
    userId: "user-sa",
    companyId: "company-1",
    role: "super_admin",
    isActingAs: true,
  };

  const memberCtx: AppContext = {
    kind: "company",
    userId: "user-member",
    companyId: "company-1",
    role: "member",
    isActingAs: false,
  };

  const platformCtx: AppContext = {
    kind: "platform",
    userId: "user-sa",
    role: "super_admin",
  };

  it("allows only company admin and super_admin to access issuer credentials", () => {
    expect(can(adminCtx, "issuers:credentials")).toBe(true);
    expect(can(superAdminCompanyCtx, "issuers:credentials")).toBe(true);
    expect(can(memberCtx, "issuers:credentials")).toBe(false);
    expect(can(platformCtx, "issuers:credentials")).toBe(false);
  });

  it("still allows company members to read issuer metadata", () => {
    expect(can(memberCtx, "issuers:read")).toBe(true);
  });
});
