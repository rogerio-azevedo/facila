import type { ServiceOrderBillingMode, ServiceOrderStatus } from "@facila/shared";

export type AnalyticsOrderInput = {
  id: string;
  code: string;
  status: ServiceOrderStatus;
  clientId: string;
  contractId: string | null;
  assignedTechnicianId: string | null;
  createdAt: Date;
  checkedInAt: Date | null;
  completedAt: Date | null;
  slaResolutionDueAt: Date | null;
  laborMinutes: number | null;
  quoteApprovedAt: Date | null;
  quoteRejectionReason: string | null;
  customerRating: number | null;
  reworkOfServiceOrderId: string | null;
};

export type AnalyticsOrderItemInput = {
  serviceOrderId: string;
  itemKind: "product" | "service";
  productId: string | null;
  description: string;
  quantity: number;
  unitCost: number;
  totalPrice: number;
  billingMode: ServiceOrderBillingMode;
  approvalStatus: "pre_approved" | "pending_customer" | "approved" | "rejected";
};

export type AnalyticsContractInput = {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
  monthlyAmount: number;
};

export type AnalyticsTechnicianInput = {
  userId: string;
  name: string;
  hourlyCost: number;
};

export type TechnicianPerformanceRow = {
  userId: string;
  name: string;
  completedCount: number;
  reworkCount: number;
  ftfrPercent: number;
  avgResolutionHours: number;
  avgRating: number | null;
  totalLaborMinutes: number;
};

export type ContractProfitabilityRow = {
  contractId: string;
  contractName: string;
  clientName: string;
  periodRevenue: number;
  extraBilledRevenue: number;
  laborCost: number;
  coveredPartsCost: number;
  totalOperationalCost: number;
  netMargin: number;
  marginPercent: number;
  ordersCount: number;
  reworkCount: number;
  health: "healthy" | "attention" | "deficit";
};

export type ProductReworkRow = {
  productKey: string;
  description: string;
  reworkOrdersCount: number;
  totalOrdersCount: number;
  reworkRatePercent: number;
};

export type ServiceOrdersAnalyticsSummary = {
  periodDays: number;
  totalOrders: number;
  completedOrders: number;
  openOrders: number;
  reworkOrders: number;
  ftfrPercent: number;
  slaEligibleCount: number;
  slaMetCount: number;
  slaCompliancePercent: number;
  avgResponseHours: number;
  avgResolutionHours: number;
  ratedCount: number;
  avgCsat: number | null;
  quotesDecidedCount: number;
  quotesApprovedCount: number;
  quoteConversionPercent: number;
  extraRevenueConverted: number;
  technicians: TechnicianPerformanceRow[];
  contractProfitability: ContractProfitabilityRow[];
  reworkProducts: ProductReworkRow[];
};

const COVERED_COST_MODES: ReadonlySet<ServiceOrderBillingMode> = new Set([
  "included_in_contract",
  "warranty",
  "comodato",
]);

const BILLABLE_MODES: ReadonlySet<ServiceOrderBillingMode> = new Set([
  "billable_now",
  "billable_next_cycle",
]);

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function computeServiceOrdersAnalytics(params: {
  periodDays: number;
  orders: AnalyticsOrderInput[];
  items: AnalyticsOrderItemInput[];
  contracts: AnalyticsContractInput[];
  technicians: AnalyticsTechnicianInput[];
  defaultHourlyCost?: number;
}): ServiceOrdersAnalyticsSummary {
  const defaultHourlyCost = params.defaultHourlyCost ?? 65;
  const techById = new Map(params.technicians.map((t) => [t.userId, t] as const));

  const itemsByOrderId = new Map<string, AnalyticsOrderItemInput[]>();
  for (const item of params.items) {
    if (item.approvalStatus === "rejected") continue;
    const list = itemsByOrderId.get(item.serviceOrderId) ?? [];
    list.push(item);
    itemsByOrderId.set(item.serviceOrderId, list);
  }

  const nonCanceled = params.orders.filter((o) => o.status !== "canceled");
  const completed = nonCanceled.filter(
    (o) => o.status === "completed" || o.status === "invoiced",
  );
  const openOrders = nonCanceled.filter(
    (o) => o.status !== "completed" && o.status !== "invoiced",
  ).length;
  const reworkOrders = nonCanceled.filter((o) => Boolean(o.reworkOfServiceOrderId));

  // FTFR (First-Time Fix Rate): % de OS não-retrabalho entre concluídas + retrabalhos abertos
  const ftfrDenominator = completed.length;
  const completedWithoutRework = completed.filter((o) => !o.reworkOfServiceOrderId).length;
  const ftfrPercent =
    ftfrDenominator > 0
      ? round2((completedWithoutRework / ftfrDenominator) * 100)
      : 100;

  // SLA compliance & TMA / TMS
  let slaEligibleCount = 0;
  let slaMetCount = 0;
  let responseHoursSum = 0;
  let responseCount = 0;
  let resolutionHoursSum = 0;
  let resolutionCount = 0;

  for (const o of completed) {
    if (o.slaResolutionDueAt && o.completedAt) {
      slaEligibleCount += 1;
      if (o.completedAt.getTime() <= o.slaResolutionDueAt.getTime()) {
        slaMetCount += 1;
      }
    }
    if (o.checkedInAt) {
      const hrs = Math.max(
        0,
        (o.checkedInAt.getTime() - o.createdAt.getTime()) / 3_600_000,
      );
      responseHoursSum += hrs;
      responseCount += 1;
    }
    if (o.completedAt) {
      const hrs = Math.max(
        0,
        (o.completedAt.getTime() - o.createdAt.getTime()) / 3_600_000,
      );
      resolutionHoursSum += hrs;
      resolutionCount += 1;
    }
  }

  const slaCompliancePercent =
    slaEligibleCount > 0 ? round2((slaMetCount / slaEligibleCount) * 100) : 100;
  const avgResponseHours =
    responseCount > 0 ? round2(responseHoursSum / responseCount) : 0;
  const avgResolutionHours =
    resolutionCount > 0 ? round2(resolutionHoursSum / resolutionCount) : 0;

  // CSAT
  const ratedOrders = params.orders.filter(
    (o) => typeof o.customerRating === "number" && o.customerRating >= 1,
  );
  const avgCsat =
    ratedOrders.length > 0
      ? round2(
          ratedOrders.reduce((acc, o) => acc + (o.customerRating ?? 0), 0) /
            ratedOrders.length,
        )
      : null;

  // Conversão de orçamentos & receita extra faturada
  const quotesApproved = params.orders.filter((o) => Boolean(o.quoteApprovedAt));
  const quotesRejected = params.orders.filter(
    (o) => !o.quoteApprovedAt && Boolean(o.quoteRejectionReason),
  );
  const quotesDecidedCount = quotesApproved.length + quotesRejected.length;
  const quoteConversionPercent =
    quotesDecidedCount > 0
      ? round2((quotesApproved.length / quotesDecidedCount) * 100)
      : 0;

  let extraRevenueConverted = 0;
  for (const o of completed) {
    const orderItems = itemsByOrderId.get(o.id) ?? [];
    for (const it of orderItems) {
      if (BILLABLE_MODES.has(it.billingMode)) {
        extraRevenueConverted += it.totalPrice;
      }
    }
  }
  extraRevenueConverted = round2(extraRevenueConverted);

  // Desempenho por técnico
  const techBuckets = new Map<
    string,
    {
      name: string;
      completedCount: number;
      reworkCount: number;
      resHoursSum: number;
      resCount: number;
      ratingSum: number;
      ratingCount: number;
      totalLaborMinutes: number;
    }
  >();

  for (const o of completed) {
    if (!o.assignedTechnicianId) continue;
    const techInfo = techById.get(o.assignedTechnicianId);
    const bucket = techBuckets.get(o.assignedTechnicianId) ?? {
      name: techInfo?.name ?? "Técnico",
      completedCount: 0,
      reworkCount: 0,
      resHoursSum: 0,
      resCount: 0,
      ratingSum: 0,
      ratingCount: 0,
      totalLaborMinutes: 0,
    };

    bucket.completedCount += 1;
    if (o.reworkOfServiceOrderId) bucket.reworkCount += 1;
    if (o.completedAt) {
      bucket.resHoursSum += Math.max(
        0,
        (o.completedAt.getTime() - o.createdAt.getTime()) / 3_600_000,
      );
      bucket.resCount += 1;
    }
    if (o.customerRating != null) {
      bucket.ratingSum += o.customerRating;
      bucket.ratingCount += 1;
    }
    bucket.totalLaborMinutes += o.laborMinutes ?? 0;
    techBuckets.set(o.assignedTechnicianId, bucket);
  }

  const technicians: TechnicianPerformanceRow[] = [...techBuckets.entries()]
    .map(([userId, b]) => ({
      userId,
      name: b.name,
      completedCount: b.completedCount,
      reworkCount: b.reworkCount,
      ftfrPercent:
        b.completedCount > 0
          ? round2(((b.completedCount - b.reworkCount) / b.completedCount) * 100)
          : 100,
      avgResolutionHours: b.resCount > 0 ? round2(b.resHoursSum / b.resCount) : 0,
      avgRating: b.ratingCount > 0 ? round2(b.ratingSum / b.ratingCount) : null,
      totalLaborMinutes: b.totalLaborMinutes,
    }))
    .sort((a, b) => b.completedCount - a.completedCount);

  // Retrabalho por produto/equipamento
  const productReworkMap = new Map<
    string,
    { description: string; reworkOrders: Set<string>; allOrders: Set<string> }
  >();
  for (const o of nonCanceled) {
    const orderItems = itemsByOrderId.get(o.id) ?? [];
    for (const it of orderItems) {
      if (it.itemKind !== "product") continue;
      const key = it.productId ?? it.description.toLowerCase();
      const entry = productReworkMap.get(key) ?? {
        description: it.description,
        reworkOrders: new Set<string>(),
        allOrders: new Set<string>(),
      };
      entry.allOrders.add(o.id);
      if (o.reworkOfServiceOrderId) {
        entry.reworkOrders.add(o.id);
      }
      productReworkMap.set(key, entry);
    }
  }

  const reworkProducts: ProductReworkRow[] = [...productReworkMap.entries()]
    .filter(([, v]) => v.reworkOrders.size > 0)
    .map(([productKey, v]) => ({
      productKey,
      description: v.description,
      reworkOrdersCount: v.reworkOrders.size,
      totalOrdersCount: v.allOrders.size,
      reworkRatePercent:
        v.allOrders.size > 0
          ? round2((v.reworkOrders.size / v.allOrders.size) * 100)
          : 0,
    }))
    .sort((a, b) => b.reworkOrdersCount - a.reworkOrdersCount)
    .slice(0, 10);

  // Rentabilidade Real por Contrato (Receita do Período + Extras - Horas Técnicas - Peças Cobertas)
  const periodMonths = Math.max(1, params.periodDays / 30);
  const contractProfitability: ContractProfitabilityRow[] = params.contracts
    .map((contract) => {
      const contractOrders = nonCanceled.filter((o) => o.contractId === contract.id);
      let laborCost = 0;
      let coveredPartsCost = 0;
      let extraBilledRevenue = 0;
      let contractRework = 0;

      for (const o of contractOrders) {
        if (o.reworkOfServiceOrderId) contractRework += 1;
        const techHourly = o.assignedTechnicianId
          ? (techById.get(o.assignedTechnicianId)?.hourlyCost ?? defaultHourlyCost)
          : defaultHourlyCost;
        const minutes = o.laborMinutes ?? 0;
        laborCost += (minutes / 60) * techHourly;

        const orderItems = itemsByOrderId.get(o.id) ?? [];
        for (const it of orderItems) {
          if (COVERED_COST_MODES.has(it.billingMode)) {
            coveredPartsCost += it.quantity * it.unitCost;
          } else if (BILLABLE_MODES.has(it.billingMode)) {
            extraBilledRevenue += it.totalPrice;
          }
        }
      }

      const periodRevenue = round2(contract.monthlyAmount * periodMonths);
      const totalRevenue = round2(periodRevenue + extraBilledRevenue);
      const totalOperationalCost = round2(laborCost + coveredPartsCost);
      const netMargin = round2(totalRevenue - totalOperationalCost);
      const marginPercent =
        totalRevenue > 0 ? round2((netMargin / totalRevenue) * 100) : 0;

      const health: ContractProfitabilityRow["health"] =
        marginPercent < 20
          ? "deficit"
          : marginPercent < 50
            ? "attention"
            : "healthy";

      return {
        contractId: contract.id,
        contractName: contract.name,
        clientName: contract.clientName,
        periodRevenue,
        extraBilledRevenue: round2(extraBilledRevenue),
        laborCost: round2(laborCost),
        coveredPartsCost: round2(coveredPartsCost),
        totalOperationalCost,
        netMargin,
        marginPercent,
        ordersCount: contractOrders.length,
        reworkCount: contractRework,
        health,
      };
    })
    // Ordena pelos contratos mais deficitários / críticos primeiro (ação gerencial!)
    .sort((a, b) => a.marginPercent - b.marginPercent);

  return {
    periodDays: params.periodDays,
    totalOrders: nonCanceled.length,
    completedOrders: completed.length,
    openOrders,
    reworkOrders: reworkOrders.length,
    ftfrPercent,
    slaEligibleCount,
    slaMetCount,
    slaCompliancePercent,
    avgResponseHours,
    avgResolutionHours,
    ratedCount: ratedOrders.length,
    avgCsat,
    quotesDecidedCount,
    quotesApprovedCount: quotesApproved.length,
    quoteConversionPercent,
    extraRevenueConverted,
    technicians,
    contractProfitability,
    reworkProducts,
  };
}
