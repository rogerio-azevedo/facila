import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { CompanyContext } from "@/server/dal/context";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";

describe("CRM opportunity ownership scope (canActorAccessCrmOwner)", () => {
  const companyId = "company-rf-azevedo";

  const salesA: CompanyContext = {
    kind: "company",
    userId: "user-sales-a",
    companyId,
    role: "sales",
    isActingAs: false,
  };

  const admin: CompanyContext = {
    kind: "company",
    userId: "user-admin",
    companyId,
    role: "admin",
    isActingAs: false,
  };

  const member: CompanyContext = {
    kind: "company",
    userId: "user-member",
    companyId,
    role: "member",
    isActingAs: false,
  };

  const superAdminActing: CompanyContext = {
    kind: "company",
    userId: "user-super-admin",
    companyId,
    role: "super_admin",
    isActingAs: true,
  };

  const technician: CompanyContext = {
    kind: "company",
    userId: "user-tech",
    companyId,
    role: "technician",
    isActingAs: false,
  };

  it("allows sales to access own or unassigned opportunities, and blocks other sellers", () => {
    expect(canActorAccessCrmOwner(salesA, "user-sales-a")).toBe(true);
    expect(canActorAccessCrmOwner(salesA, null)).toBe(true);
    expect(canActorAccessCrmOwner(salesA, undefined)).toBe(true);
    expect(canActorAccessCrmOwner(salesA, "user-sales-b")).toBe(false);
  });

  it("allows team management roles (admin, member, super_admin acting-as) on any owner", () => {
    for (const ctx of [admin, member, superAdminActing]) {
      expect(canActorAccessCrmOwner(ctx, "user-sales-a")).toBe(true);
      expect(canActorAccessCrmOwner(ctx, "user-sales-b")).toBe(true);
      expect(canActorAccessCrmOwner(ctx, null)).toBe(true);
    }
  });

  it("always denies technician from CRM owner scope", () => {
    expect(canActorAccessCrmOwner(technician, "user-tech")).toBe(false);
    expect(canActorAccessCrmOwner(technician, null)).toBe(false);
    expect(canActorAccessCrmOwner(technician, "user-sales-a")).toBe(false);
  });
});
