import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

const mocks = vi.hoisted(() => ({
  listActiveMembershipsByUserId: vi.fn(),
  getMembership: vi.fn(),
  companyFindFirst: vi.fn(),
}));

vi.mock("@/server/dal/company-members", () => ({
  listActiveMembershipsByUserId: mocks.listActiveMembershipsByUserId,
  getMembership: mocks.getMembership,
}));

vi.mock("@/server/db", () => ({
  db: {
    query: {
      companies: {
        findFirst: mocks.companyFindFirst,
      },
    },
  },
}));

import { generateOpaqueToken, hashOpaqueToken } from "@/server/auth/tokens";
import { resolveSessionCompanyContext } from "@/server/dal/session";

describe("access tokens and multi-company session resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hashes opaque tokens deterministically via SHA-256 without returning the raw token", () => {
    const raw = generateOpaqueToken(32);
    const hashA = hashOpaqueToken(raw);
    const hashB = hashOpaqueToken(raw);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(raw);
    expect(hashA).toHaveLength(64);
  });

  it("prioritizes user.lastActiveCompanyId on login after accepting an invite in a second company", async () => {
    const companyA = "11111111-1111-4111-8111-111111111111";
    const companyB = "22222222-2222-4222-8222-222222222222";

    mocks.listActiveMembershipsByUserId.mockResolvedValue([
      { companyId: companyA, role: "admin", status: "active" },
      { companyId: companyB, role: "sales", status: "active" },
    ]);

    const ctx = await resolveSessionCompanyContext({
      id: "user-multi",
      name: "Usuário Multi",
      email: "multi@test.com",
      emailVerified: null,
      image: null,
      passwordHash: "hash",
      platformRole: "user",
      tokenVersion: 1,
      lastActiveCompanyId: companyB,
      createdAt: new Date(),
    });

    expect(ctx).toEqual({
      activeCompanyId: companyB,
      companyRole: "sales",
      isActingAs: false,
      suspendedCompanyId: null,
    });
  });

  it("returns explicit suspendedCompanyId instead of silently jumping to Company B when active Company A is suspended", async () => {
    const companyA = "11111111-1111-4111-8111-111111111111";
    const companyB = "22222222-2222-4222-8222-222222222222";

    mocks.listActiveMembershipsByUserId.mockResolvedValue([
      { companyId: companyB, role: "sales", status: "active" },
    ]);
    mocks.getMembership.mockResolvedValue({
      companyId: companyA,
      role: "admin",
      status: "suspended",
    });

    const ctx = await resolveSessionCompanyContext(
      {
        id: "user-multi",
        name: "Usuário Multi",
        email: "multi@test.com",
        emailVerified: null,
        image: null,
        passwordHash: "hash",
        platformRole: "user",
        tokenVersion: 1,
        lastActiveCompanyId: companyA,
        createdAt: new Date(),
      },
      { activeCompanyId: companyA },
    );

    expect(ctx).toEqual({
      activeCompanyId: null,
      companyRole: null,
      isActingAs: false,
      suspendedCompanyId: companyA,
    });
  });
});
