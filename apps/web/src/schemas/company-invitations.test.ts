import { describe, expect, it } from "vitest";

import {
  acceptCompanyInvitationSchema,
  createCompanyInvitationSchema,
  resendCompanyInvitationSchema,
} from "@/schemas/company-invitations";
import { companyMemberSchema } from "@/schemas/company-members";

describe("company invitation & member schemas (no implicit legacy member default)", () => {
  it("rejects creating an invitation without an explicit role", () => {
    const missingRole = createCompanyInvitationSchema.safeParse({
      email: "vendedor@rfazevedo.com.br",
    });
    expect(missingRole.success).toBe(false);

    const validSales = createCompanyInvitationSchema.safeParse({
      email: "  Vendedor@RFazevedo.com.br ",
      role: "sales",
    });
    expect(validSales.success).toBe(true);
    if (validSales.success) {
      expect(validSales.data.email).toBe("vendedor@rfazevedo.com.br");
      expect(validSales.data.role).toBe("sales");
    }
  });

  it("rejects adding a company member without an explicit role", () => {
    const missingRole = companyMemberSchema.safeParse({
      companyId: "11111111-1111-4111-8111-111111111111",
      userId: "user-1",
    });
    expect(missingRole.success).toBe(false);

    const validTech = companyMemberSchema.safeParse({
      companyId: "11111111-1111-4111-8111-111111111111",
      userId: "user-1",
      role: "technician",
    });
    expect(validTech.success).toBe(true);
  });

  it("validates resend and accept schemas", () => {
    expect(
      resendCompanyInvitationSchema.safeParse({
        invitationId: "11111111-1111-4111-8111-111111111111",
        role: "sales",
      }).success,
    ).toBe(true);

    expect(
      acceptCompanyInvitationSchema.safeParse({
        token: "short",
      }).success,
    ).toBe(false);

    expect(
      acceptCompanyInvitationSchema.safeParse({
        token: "a-valid-opaque-invitation-token-123456",
        password: "Password1",
      }).success,
    ).toBe(true);
  });
});
