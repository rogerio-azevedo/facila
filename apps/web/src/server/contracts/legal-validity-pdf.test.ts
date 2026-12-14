import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateLegalValidityGuidePdf } from "@/server/contracts/legal-validity-pdf";

describe("legal-validity-pdf", () => {
  it("gera PDF institucional válido da Declaração de Validade Jurídica", async () => {
    const pdf = await generateLegalValidityGuidePdf({
      appUrl: "https://facila.app.br",
      platformCertificateCn: "FACILA TECNOLOGIA LTDA:12345678000190",
      tsaProviderLabel: "ACT ICP-Brasil",
    });

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(2_000);
  });

  it("gera PDF mesmo sem camadas opcionais PAdES/TSA configuradas", async () => {
    const pdf = await generateLegalValidityGuidePdf();

    expect(pdf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(2_000);
  });
});
