import { describe, expect, it } from "vitest";

import {
  buildGoogleMapsDirectionsUrl,
  buildWhatsappUrl,
  classifyNextActionHealth,
  computeProposalTotals,
  computeWeightedForecast,
  formatProposalCode,
  interpolateWhatsappTemplate,
  isDealRotting,
  isProposalExpired,
  normalizeBrazilianPhoneToWhatsapp,
} from "@/lib/crm-helpers";

describe("CRM pure domain helpers", () => {
  it("classifies next action health (none, overdue, today, upcoming)", () => {
    const now = new Date("2026-12-09T14:00:00.000Z");
    expect(classifyNextActionHealth(null, now)).toBe("none");
    expect(classifyNextActionHealth(new Date("2026-12-09T10:00:00.000Z"), now)).toBe("overdue");
    expect(classifyNextActionHealth(new Date("2026-12-09T18:00:00.000Z"), now)).toBe("today");
    expect(classifyNextActionHealth(new Date("2026-12-12T10:00:00.000Z"), now)).toBe("upcoming");
  });

  it("detects rotting deals only for open deals exceeding stage rottingDays", () => {
    const now = new Date("2026-12-10T12:00:00.000Z");
    const entered5DaysAgo = new Date("2026-12-05T10:00:00.000Z");

    const rotting = isDealRotting({
      status: "open",
      stageEnteredAt: entered5DaysAgo,
      rottingDays: 4,
      now,
    });
    expect(rotting.isRotting).toBe(true);
    expect(rotting.daysInStage).toBe(5);
    expect(rotting.overdueByDays).toBe(1);

    const wonNotRotting = isDealRotting({
      status: "won",
      stageEnteredAt: entered5DaysAgo,
      rottingDays: 2,
      now,
    });
    expect(wonNotRotting.isRotting).toBe(false);
  });

  it("computes proposal totals splitting one-time and recurring (MRR) cleanly with global discount", () => {
    const res = computeProposalTotals({
      items: [
        { billingKind: "one_time", quantity: 3, unitPrice: 1000, discount: 100 },
        { billingKind: "one_time", quantity: 1, unitPrice: 500, discount: 0 },
        { billingKind: "recurring", quantity: 1, unitPrice: 450, discount: 50 },
      ],
      globalDiscount: 200,
    });

    expect(res.itemTotals).toEqual(["2900.00", "500.00", "400.00"]);
    expect(res.oneTimeSubtotal).toBe("3400.00");
    expect(res.mrrSubtotal).toBe("400.00");
    expect(res.discountAmount).toBe("200.00");
    expect(res.totalOneTimeAmount).toBe("3200.00");
    expect(res.totalMrrAmount).toBe("400.00");
  });

  it("computes weighted forecast separating one-time and MRR and ignoring won/lost", () => {
    const forecast = computeWeightedForecast([
      {
        status: "open",
        estimatedOneTimeAmount: 10000,
        estimatedMrrAmount: 1000,
        probabilityPercent: 60,
      },
      {
        status: "open",
        estimatedOneTimeAmount: 5000,
        estimatedMrrAmount: 500,
        probabilityPercent: 20,
      },
      {
        status: "won",
        estimatedOneTimeAmount: 50000,
        estimatedMrrAmount: 5000,
        probabilityPercent: 100,
      },
    ]);

    expect(forecast.grossOneTime).toBe(15000);
    expect(forecast.weightedOneTime).toBe(7000);
    expect(forecast.grossMrr).toBe(1500);
    expect(forecast.weightedMrr).toBe(700);
  });

  it("normalizes Brazilian phones to WhatsApp URLs and interpolates templates safely", () => {
    expect(normalizeBrazilianPhoneToWhatsapp("(11) 98765-4321")).toBe("5511987654321");
    expect(normalizeBrazilianPhoneToWhatsapp("5511987654321")).toBe("5511987654321");
    expect(normalizeBrazilianPhoneToWhatsapp("123")).toBeNull();

    const text = interpolateWhatsappTemplate("Olá {{contato}}, sou {{vendedor}} da {{empresa}}.", {
      contato: "Carlos",
      vendedor: "Ana",
      empresa: "Facila",
    });
    expect(text).toBe("Olá Carlos, sou Ana da Facila.");

    const url = buildWhatsappUrl("(11) 98765-4321", text);
    expect(url).toContain("https://wa.me/5511987654321?text=");
  });

  it("builds Google Maps directions URLs and handles proposal code & expiration", () => {
    expect(buildGoogleMapsDirectionsUrl({ latitude: -23.55, longitude: -46.63 })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=-23.55,-46.63",
    );
    expect(formatProposalCode(12, 2)).toBe("PROP-0012-v2");
    expect(
      isProposalExpired("2026-12-01", new Date("2026-12-09T10:00:00.000Z")),
    ).toBe(true);
    expect(
      isProposalExpired("2026-12-15", new Date("2026-12-09T10:00:00.000Z")),
    ).toBe(false);
  });
});
