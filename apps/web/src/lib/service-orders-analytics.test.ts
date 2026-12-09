import { describe, expect, it } from "vitest";

import { computeServiceOrdersAnalytics } from "./service-orders-analytics";

describe("service-orders operational BI & contract profitability math", () => {
  it("computes FTFR, SLA compliance, CSAT, and flags deficit vs healthy contracts", () => {
    const t0 = new Date("2026-11-01T10:00:00Z");
    const t1 = new Date("2026-11-01T12:00:00Z");
    const t2 = new Date("2026-11-01T16:00:00Z");
    const slaOk = new Date("2026-11-02T10:00:00Z");
    const slaMissed = new Date("2026-11-01T14:00:00Z");

    const summary = computeServiceOrdersAnalytics({
      periodDays: 30,
      technicians: [{ userId: "tech-1", name: "Carlos", hourlyCost: 100 }],
      contracts: [
        {
          id: "c-deficit",
          name: "Monitoramento Loja X",
          clientId: "cli-1",
          clientName: "Loja X",
          monthlyAmount: 300,
        },
        {
          id: "c-healthy",
          name: "Portaria Condomínio Y",
          clientId: "cli-2",
          clientName: "Condomínio Y",
          monthlyAmount: 2500,
        },
      ],
      orders: [
        {
          id: "os-1",
          code: "OS-0001",
          status: "completed",
          clientId: "cli-1",
          contractId: "c-deficit",
          assignedTechnicianId: "tech-1",
          createdAt: t0,
          checkedInAt: t1,
          completedAt: t2,
          slaResolutionDueAt: slaMissed,
          laborMinutes: 120, // R$ 200 mão de obra
          quoteApprovedAt: null,
          quoteRejectionReason: null,
          customerRating: 4,
          reworkOfServiceOrderId: null,
        },
        {
          id: "os-2",
          code: "OS-0002",
          status: "invoiced",
          clientId: "cli-1",
          contractId: "c-deficit",
          assignedTechnicianId: "tech-1",
          createdAt: t0,
          checkedInAt: t1,
          completedAt: t2,
          slaResolutionDueAt: slaOk,
          laborMinutes: 60, // R$ 100 mão de obra
          quoteApprovedAt: t1,
          quoteRejectionReason: null,
          customerRating: 5,
          reworkOfServiceOrderId: "os-1", // retrabalho!
        },
        {
          id: "os-3",
          code: "OS-0003",
          status: "completed",
          clientId: "cli-2",
          contractId: "c-healthy",
          assignedTechnicianId: "tech-1",
          createdAt: t0,
          checkedInAt: t1,
          completedAt: t2,
          slaResolutionDueAt: slaOk,
          laborMinutes: 30, // R$ 50 mão de obra
          quoteApprovedAt: null,
          quoteRejectionReason: null,
          customerRating: 5,
          reworkOfServiceOrderId: null,
        },
      ],
      items: [
        {
          serviceOrderId: "os-1",
          itemKind: "product",
          productId: "prod-sensor",
          description: "Sensor IVP",
          quantity: 1,
          unitCost: 80, // coberto pelo contrato -> custo operacional!
          totalPrice: 150,
          billingMode: "included_in_contract",
          approvalStatus: "pre_approved",
        },
        {
          serviceOrderId: "os-2",
          itemKind: "product",
          productId: "prod-sensor",
          description: "Sensor IVP",
          quantity: 1,
          unitCost: 80,
          totalPrice: 150,
          billingMode: "warranty",
          approvalStatus: "pre_approved",
        },
        {
          serviceOrderId: "os-3",
          itemKind: "service",
          productId: null,
          description: "Ponto Extra Câmera",
          quantity: 1,
          unitCost: 40,
          totalPrice: 400,
          billingMode: "billable_now",
          approvalStatus: "approved",
        },
      ],
    });

    // 3 concluídas, 1 retrabalho -> FTFR = 66.67%
    expect(summary.ftfrPercent).toBe(66.67);
    // 2 de 3 dentro do SLA -> 66.67%
    expect(summary.slaCompliancePercent).toBe(66.67);
    expect(summary.avgResponseHours).toBe(2);
    expect(summary.avgResolutionHours).toBe(6);
    expect(summary.avgCsat).toBe(4.67);
    expect(summary.extraRevenueConverted).toBe(400);

    // Primeiro contrato no ranking deve ser o deficitário (Loja X: R$ 300 receita - R$ 460 custo = -R$ 160)
    expect(summary.contractProfitability[0]).toMatchObject({
      contractId: "c-deficit",
      laborCost: 300,
      coveredPartsCost: 160,
      netMargin: -160,
      health: "deficit",
    });

    // Segundo contrato: Condomínio Y (R$ 2500 + R$ 400 extra - R$ 50 custo = R$ 2850 saudável)
    expect(summary.contractProfitability[1]).toMatchObject({
      contractId: "c-healthy",
      extraBilledRevenue: 400,
      laborCost: 50,
      netMargin: 2850,
      health: "healthy",
    });

    // Produto com retrabalho detectado
    expect(summary.reworkProducts[0]).toMatchObject({
      productKey: "prod-sensor",
      reworkOrdersCount: 1,
      totalOrdersCount: 2,
      reworkRatePercent: 50,
    });
  });
});
