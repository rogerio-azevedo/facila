import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

import {
  diffCalendarDaysUtc,
  isContractDueForReadjustmentInMonth,
} from "@/server/contracts/lifecycle-cron-service";

describe("contracts lifecycle governance helpers", () => {
  it("calcula diferença em dias corridos UTC com precisão", () => {
    const a = new Date(Date.UTC(2026, 11, 31));
    const b = new Date(Date.UTC(2026, 11, 1));
    expect(diffCalendarDaysUtc(a, b)).toBe(30);
    expect(diffCalendarDaysUtc(b, a)).toBe(-30);
  });

  it("identifica contratos elegíveis para reajuste anual no mês", () => {
    const ref = new Date(Date.UTC(2026, 11, 14)); // Dezembro (12)

    // Elegível: ativo, mês 12, início há > 1 ano, nunca reajustado
    expect(
      isContractDueForReadjustmentInMonth(
        {
          status: "active",
          readjustmentIndex: "IPCA",
          readjustmentMonth: 12,
          lastReadjustedAt: null,
          startDate: new Date(Date.UTC(2025, 11, 1)),
        },
        ref,
      ),
    ).toBe(true);

    // Não elegível: contrato recém-iniciado (< 300 dias)
    expect(
      isContractDueForReadjustmentInMonth(
        {
          status: "active",
          readjustmentIndex: "IPCA",
          readjustmentMonth: 12,
          lastReadjustedAt: null,
          startDate: new Date(Date.UTC(2026, 8, 1)),
        },
        ref,
      ),
    ).toBe(false);

    // Não elegível: já reajustado recentemente
    expect(
      isContractDueForReadjustmentInMonth(
        {
          status: "active",
          readjustmentIndex: "IGPM",
          readjustmentMonth: 12,
          lastReadjustedAt: new Date(Date.UTC(2026, 11, 2)),
          startDate: new Date(Date.UTC(2024, 11, 1)),
        },
        ref,
      ),
    ).toBe(false);

    // Não elegível: mês diferente ou inativo
    expect(
      isContractDueForReadjustmentInMonth(
        {
          status: "active",
          readjustmentIndex: "IPCA",
          readjustmentMonth: 6,
          lastReadjustedAt: null,
          startDate: new Date(Date.UTC(2024, 5, 1)),
        },
        ref,
      ),
    ).toBe(false);
  });
});
