import { describe, expect, it } from "vitest";

import { crmAccountSchema, normalizeOptionalAccountDocument } from "@/schemas/crm-accounts";

describe("crmAccountSchema", () => {
  it("allows creating a prospect without CPF or CNPJ", () => {
    const parsed = crmAccountSchema.safeParse({
      name: "Padaria Central",
      phone: "(11) 99999-0000",
    });
    expect(parsed.success).toBe(true);
    expect(normalizeOptionalAccountDocument(null)).toEqual({
      normalizedDocument: null,
      inferredPersonType: null,
    });
  });

  it("rejects malformed CPF/CNPJ while accepting valid CNPJ", () => {
    const invalid = crmAccountSchema.safeParse({
      name: "Empresa Teste",
      document: "11.111.111/1111-11",
    });
    expect(invalid.success).toBe(false);

    const valid = crmAccountSchema.safeParse({
      name: "Empresa Real Ltda",
      document: "11.222.333/0001-81",
    });
    expect(valid.success).toBe(true);
    expect(normalizeOptionalAccountDocument("11.222.333/0001-81")).toEqual({
      normalizedDocument: "11222333000181",
      inferredPersonType: "organization",
    });
  });
});
