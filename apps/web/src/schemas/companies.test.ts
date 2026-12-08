import { describe, expect, it } from "vitest";

import {
  companySlugSchema,
  deleteCompanySchema,
  platformUpdateCompanySchema,
} from "@/schemas/companies";

describe("companies schemas", () => {
  it("validates and normalizes company slugs", () => {
    expect(companySlugSchema.parse("  Porter-Vitoria  ")).toBe("porter-vitoria");
    expect(companySlugSchema.safeParse("a").success).toBe(false);
    expect(companySlugSchema.safeParse("porter--vitoria").success).toBe(false);
    expect(companySlugSchema.safeParse("-porter").success).toBe(false);
    expect(companySlugSchema.safeParse("porter vitória").success).toBe(false);
  });

  it("validates platform update payload with optional fields", () => {
    const parsed = platformUpdateCompanySchema.parse({
      name: "Porter Vitória",
      slug: "porter-vitoria",
      legalName: "  ",
      document: "11.222.333/0001-81",
      email: "Contato@Porter.com.br",
      phone: "(27) 99999-8888",
      logoUrl: "",
    });

    expect(parsed).toEqual({
      name: "Porter Vitória",
      slug: "porter-vitoria",
      legalName: null,
      document: "11222333000181",
      email: "contato@porter.com.br",
      phone: "27999998888",
      logoUrl: null,
    });
  });

  it("rejects invalid CNPJ in platform update", () => {
    const result = platformUpdateCompanySchema.safeParse({
      name: "Porter Vitória",
      slug: "porter-vitoria",
      document: "11.222.333/0001-99",
    });

    expect(result.success).toBe(false);
  });

  it("validates delete company confirmation payload", () => {
    const validUuid = "550e8400-e29b-41d4-a716-446655440000";
    expect(
      deleteCompanySchema.parse({ companyId: validUuid, confirmSlug: " Porter-Vitoria " }),
    ).toEqual({
      companyId: validUuid,
      confirmSlug: "porter-vitoria",
    });

    expect(deleteCompanySchema.safeParse({ companyId: "invalid", confirmSlug: "abc" }).success).toBe(
      false,
    );
    expect(deleteCompanySchema.safeParse({ companyId: validUuid, confirmSlug: "   " }).success).toBe(
      false,
    );
  });
});
