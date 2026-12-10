import "server-only";

import { and, desc, eq, isNull, ne } from "drizzle-orm";

import { computeWeightedForecast } from "@/lib/crm-helpers";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  accountsReceivable,
  addresses,
  clients,
  companyMembers,
  contracts,
  crmAccounts,
  crmActivities,
  crmLocations,
  crmLossReasons,
  crmOpportunities,
  crmOpportunityLinks,
  crmPipelineStages,
  productInvoices,
  salesOrders,
  serviceOrders,
  users,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type CrmMapPin = {
  id: string;
  layer: "prospect" | "client";
  accountId: string | null;
  clientId: string | null;
  name: string;
  phone: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  hasActiveContract: boolean;
  hasOpenOpportunity: boolean;
  openOpportunityId: string | null;
  openOpportunityTitle: string | null;
  openOpportunityStageName: string | null;
  hasVisitToday: boolean;
  isInactiveClient: boolean;
  addressLabel: string;
  addressSource: "visit" | "erp";
  latitude: number | null;
  longitude: number | null;
  geocodeStatus: string;
};

export type CrmMapDataResult = {
  pins: CrmMapPin[];
  missingCoords: CrmMapPin[];
};

/**
 * Carrega o mapa em 2 camadas independentes (Prospects e Clientes Ativos) sem clonar `clients`.
 * Aplica rigorosamente escopo multi-tenant e visibilidade por carteira, e devolve separadamente
 * os registros sem coordenadas para ajuste manual ou visualização em lista.
 */
export async function loadCrmMapData(
  ctx: CompanyContext,
  filters?: {
    layer?: "all" | "prospect" | "client";
    ownerUserId?: string;
    onlyActiveContracts?: boolean;
    onlyVisitsToday?: boolean;
    onlyInactiveClients?: boolean;
    bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number } | null;
  },
): Promise<CrmMapDataResult> {
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);
  const canViewTeam = can(ctx, "crm:manage-team");

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  const inactiveCutoff = new Date(
    Date.now() - bundle.settings.inactiveClientDays * 24 * 60 * 60 * 1000,
  );

  const [
    accountRows,
    locationRows,
    clientRows,
    addressRows,
    activeContractsRows,
    openOppRows,
    stageRows,
    visitRows,
    memberRows,
    recentSalesRows,
  ] = await Promise.all([
    db
      .select()
      .from(crmAccounts)
      .where(and(eq(crmAccounts.companyId, ctx.companyId), isNull(crmAccounts.archivedAt))),
    db
      .select()
      .from(crmLocations)
      .where(and(eq(crmLocations.companyId, ctx.companyId), eq(crmLocations.isPrimary, true))),
    db
      .select({
        id: clients.id,
        name: clients.name,
        tradeName: clients.tradeName,
        phone: clients.phone,
        createdAt: clients.createdAt,
      })
      .from(clients)
      .where(and(eq(clients.companyId, ctx.companyId), isNull(clients.archivedAt))),
    db
      .select()
      .from(addresses)
      .where(and(eq(addresses.companyId, ctx.companyId), eq(addresses.ownerType, "client"))),
    db
      .select({ clientId: contracts.clientId })
      .from(contracts)
      .where(
        and(
          eq(contracts.companyId, ctx.companyId),
          eq(contracts.status, "active"),
          isNull(contracts.archivedAt),
        ),
      ),
    db
      .select()
      .from(crmOpportunities)
      .where(
        and(
          eq(crmOpportunities.companyId, ctx.companyId),
          eq(crmOpportunities.status, "open"),
          isNull(crmOpportunities.archivedAt),
        ),
      ),
    db
      .select({ id: crmPipelineStages.id, name: crmPipelineStages.name })
      .from(crmPipelineStages)
      .where(eq(crmPipelineStages.companyId, ctx.companyId)),
    db
      .select({ accountId: crmActivities.accountId, dueAt: crmActivities.dueAt })
      .from(crmActivities)
      .where(
        and(
          eq(crmActivities.companyId, ctx.companyId),
          eq(crmActivities.type, "visit"),
          eq(crmActivities.status, "pending"),
        ),
      ),
    db
      .select({ userId: companyMembers.userId, name: users.name, email: users.email })
      .from(companyMembers)
      .innerJoin(users, eq(users.id, companyMembers.userId))
      .where(eq(companyMembers.companyId, ctx.companyId)),
    db
      .select({ clientId: salesOrders.clientId, createdAt: salesOrders.createdAt })
      .from(salesOrders)
      .where(
        and(
          eq(salesOrders.companyId, ctx.companyId),
          ne(salesOrders.status, "canceled"),
          isNull(salesOrders.archivedAt),
        ),
      )
      .orderBy(desc(salesOrders.createdAt)),
  ]);

  const ownerNameMap = new Map(memberRows.map((m) => [m.userId, m.name || m.email] as const));
  const stageNameMap = new Map(stageRows.map((s) => [s.id, s.name] as const));
  const activeContractClientIds = new Set(activeContractsRows.map((c) => c.clientId));
  const locationByAccountId = new Map(locationRows.map((l) => [l.accountId, l] as const));

  const primaryAddressByClientId = new Map<string, (typeof addressRows)[number]>();
  for (const addr of addressRows) {
    if (!addr.clientOwnerId) continue;
    const prev = primaryAddressByClientId.get(addr.clientOwnerId);
    if (!prev || (addr.isPrimary && !prev.isPrimary)) {
      primaryAddressByClientId.set(addr.clientOwnerId, addr);
    }
  }

  const visitTodayAccountIds = new Set(
    visitRows
      .filter(
        (v) =>
          v.dueAt &&
          v.dueAt.getTime() >= startOfToday.getTime() &&
          v.dueAt.getTime() <= endOfToday.getTime(),
      )
      .map((v) => v.accountId),
  );

  const openOppByAccountId = new Map<string, (typeof openOppRows)[number]>();
  for (const opp of openOppRows) {
    if (!openOppByAccountId.has(opp.accountId)) {
      openOppByAccountId.set(opp.accountId, opp);
    }
  }

  const lastSaleByClientId = new Map<string, Date>();
  for (const s of recentSalesRows) {
    if (!lastSaleByClientId.has(s.clientId)) {
      lastSaleByClientId.set(s.clientId, s.createdAt);
    }
  }

  const accountByClientId = new Map<string, (typeof accountRows)[number]>();
  for (const acc of accountRows) {
    if (acc.clientId) accountByClientId.set(acc.clientId, acc);
  }

  const formatAddr = (parts: Array<string | null | undefined>) =>
    parts.filter((p) => p && p.trim()).join(", ") || "Endereço não informado";

  const allItems: CrmMapPin[] = [];

  // Camada 1: Prospects (sem clientId vinculado)
  if (!filters?.layer || filters.layer === "all" || filters.layer === "prospect") {
    for (const acc of accountRows) {
      if (acc.clientId) continue;
      if (!canViewTeam && acc.ownerUserId && acc.ownerUserId !== ctx.userId) continue;

      const loc = locationByAccountId.get(acc.id);
      const openOpp = openOppByAccountId.get(acc.id);

      allItems.push({
        id: `prospect:${acc.id}`,
        layer: "prospect",
        accountId: acc.id,
        clientId: null,
        name: acc.tradeName || acc.name,
        phone: acc.phone,
        ownerUserId: acc.ownerUserId,
        ownerName: acc.ownerUserId ? (ownerNameMap.get(acc.ownerUserId) ?? null) : null,
        hasActiveContract: false,
        hasOpenOpportunity: Boolean(openOpp),
        openOpportunityId: openOpp?.id ?? null,
        openOpportunityTitle: openOpp?.title ?? null,
        openOpportunityStageName: openOpp ? (stageNameMap.get(openOpp.stageId) ?? null) : null,
        hasVisitToday: visitTodayAccountIds.has(acc.id),
        isInactiveClient: false,
        addressLabel: loc
          ? formatAddr([loc.street, loc.number, loc.neighborhood, loc.city, loc.state])
          : "Sem endereço cadastrado",
        addressSource: "visit",
        latitude: loc?.latitude ?? null,
        longitude: loc?.longitude ?? null,
        geocodeStatus: loc?.geocodeStatus ?? "pending",
      });
    }
  }

  // Camada 2: Clientes Ativos do ERP (mesclando com ficha CRM quando houver)
  if (!filters?.layer || filters.layer === "all" || filters.layer === "client") {
    for (const client of clientRows) {
      const linkedAcc = accountByClientId.get(client.id) ?? null;
      const ownerUserId = linkedAcc?.ownerUserId ?? null;

      if (!canViewTeam && ownerUserId && ownerUserId !== ctx.userId) continue;

      const visitLoc = linkedAcc ? locationByAccountId.get(linkedAcc.id) : undefined;
      const erpAddr = primaryAddressByClientId.get(client.id);
      const useVisit = Boolean(visitLoc && visitLoc.latitude !== null && visitLoc.longitude !== null);

      const latitude = useVisit ? (visitLoc?.latitude ?? null) : (erpAddr?.latitude ?? null);
      const longitude = useVisit ? (visitLoc?.longitude ?? null) : (erpAddr?.longitude ?? null);
      const addressLabel = useVisit
        ? formatAddr([
            visitLoc?.street,
            visitLoc?.number,
            visitLoc?.neighborhood,
            visitLoc?.city,
            visitLoc?.state,
          ])
        : erpAddr
          ? formatAddr([
              erpAddr.street,
              erpAddr.number,
              erpAddr.neighborhood,
              erpAddr.city,
              erpAddr.state,
            ])
          : "Sem endereço cadastrado";

      const openOpp = linkedAcc ? openOppByAccountId.get(linkedAcc.id) : undefined;
      const hasActiveContract = activeContractClientIds.has(client.id);
      const lastSaleAt = lastSaleByClientId.get(client.id) ?? null;
      const isInactiveClient =
        !hasActiveContract &&
        (!lastSaleAt
          ? client.createdAt.getTime() < inactiveCutoff.getTime()
          : lastSaleAt.getTime() < inactiveCutoff.getTime());

      allItems.push({
        id: `client:${client.id}`,
        layer: "client",
        accountId: linkedAcc?.id ?? null,
        clientId: client.id,
        name: client.tradeName || client.name,
        phone: client.phone ?? linkedAcc?.phone ?? null,
        ownerUserId,
        ownerName: ownerUserId ? (ownerNameMap.get(ownerUserId) ?? null) : null,
        hasActiveContract,
        hasOpenOpportunity: Boolean(openOpp),
        openOpportunityId: openOpp?.id ?? null,
        openOpportunityTitle: openOpp?.title ?? null,
        openOpportunityStageName: openOpp ? (stageNameMap.get(openOpp.stageId) ?? null) : null,
        hasVisitToday: linkedAcc ? visitTodayAccountIds.has(linkedAcc.id) : false,
        isInactiveClient,
        addressLabel,
        addressSource: useVisit ? "visit" : "erp",
        latitude,
        longitude,
        geocodeStatus:
          latitude !== null && longitude !== null
            ? (visitLoc?.geocodeStatus ?? "resolved")
            : "pending",
      });
    }
  }

  const filtered = allItems.filter((item) => {
    if (filters?.ownerUserId === "unassigned" && item.ownerUserId !== null) return false;
    if (
      filters?.ownerUserId &&
      filters.ownerUserId !== "all" &&
      filters.ownerUserId !== "unassigned" &&
      item.ownerUserId !== filters.ownerUserId
    ) {
      return false;
    }
    if (filters?.onlyActiveContracts && !item.hasActiveContract) return false;
    if (filters?.onlyVisitsToday && !item.hasVisitToday) return false;
    if (filters?.onlyInactiveClients && !item.isInactiveClient) return false;
    return true;
  });

  const pins: CrmMapPin[] = [];
  const missingCoords: CrmMapPin[] = [];

  for (const item of filtered) {
    if (item.latitude !== null && item.longitude !== null) {
      if (filters?.bounds) {
        const { minLat, maxLat, minLng, maxLng } = filters.bounds;
        if (
          item.latitude < minLat ||
          item.latitude > maxLat ||
          item.longitude < minLng ||
          item.longitude > maxLng
        ) {
          continue;
        }
      }
      pins.push(item);
    } else {
      missingCoords.push(item);
    }
  }

  return {
    pins: pins.slice(0, 300),
    missingCoords: missingCoords.slice(0, 150),
  };
}

export type CrmAnalyticsData = {
  scope: "team" | "own";
  summary: {
    openCount: number;
    wonCount: number;
    lostCount: number;
    winRatePercent: number;
    grossOneTimePipeline: number;
    weightedOneTimeForecast: number;
    grossMrrPipeline: number;
    weightedMrrForecast: number;
    wonOneTimeTotal: number;
    wonMrrTotal: number;
    avgTicketOneTime: number;
    avgTicketMrr: number;
    avgSalesCycleDays: number;
    medianSpeedToLeadMinutes: number | null;
  };
  stageBreakdown: Array<{
    stageId: string;
    stageName: string;
    probabilityPercent: number;
    count: number;
    grossOneTime: number;
    weightedOneTime: number;
    grossMrr: number;
    weightedMrr: number;
  }>;
  lossReasons: Array<{
    reasonName: string;
    count: number;
    lostValue: number;
  }>;
  origins: Array<{
    origin: string;
    total: number;
    won: number;
    conversionRate: number;
    wonValue: number;
  }>;
  owners: Array<{
    ownerId: string;
    ownerName: string;
    openCount: number;
    wonCount: number;
    lostCount: number;
    wonOneTime: number;
    wonMrr: number;
  }>;
  leadToCashBridge: {
    wonTotal: number;
    linkedClientCount: number;
    pendingRegistrationCount: number;
    withErpDocumentCount: number;
    invoicedCount: number;
    paidCount: number;
  };
};

export async function loadCrmAnalytics(
  ctx: CompanyContext,
  filters?: { pipelineId?: string; days?: number },
): Promise<CrmAnalyticsData> {
  if (!can(ctx, "crm:analytics:read")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);
  const canViewTeam =
    can(ctx, "crm:manage-team") || bundle.settings.allowSalesViewTeamAnalytics;
  const scope: "team" | "own" = canViewTeam ? "team" : "own";

  const days = filters?.days ?? 90;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const [opps, stages, lossReasonRows, memberRows, linkRows, salesRows, osRows, arRows, nfeRows] =
    await Promise.all([
      db
        .select()
        .from(crmOpportunities)
        .where(
          and(eq(crmOpportunities.companyId, ctx.companyId), isNull(crmOpportunities.archivedAt)),
        ),
      db
        .select()
        .from(crmPipelineStages)
        .where(
          and(
            eq(crmPipelineStages.companyId, ctx.companyId),
            isNull(crmPipelineStages.archivedAt),
          ),
        ),
      db
        .select()
        .from(crmLossReasons)
        .where(eq(crmLossReasons.companyId, ctx.companyId)),
      db
        .select({ userId: companyMembers.userId, name: users.name, email: users.email })
        .from(companyMembers)
        .innerJoin(users, eq(users.id, companyMembers.userId))
        .where(eq(companyMembers.companyId, ctx.companyId)),
      db
        .select()
        .from(crmOpportunityLinks)
        .where(eq(crmOpportunityLinks.companyId, ctx.companyId)),
      db
        .select({
          id: salesOrders.id,
          status: salesOrders.status,
          activeProductInvoiceId: salesOrders.activeProductInvoiceId,
        })
        .from(salesOrders)
        .where(eq(salesOrders.companyId, ctx.companyId)),
      db
        .select({ id: serviceOrders.id, status: serviceOrders.status })
        .from(serviceOrders)
        .where(eq(serviceOrders.companyId, ctx.companyId)),
      db
        .select({
          salesOrderId: accountsReceivable.salesOrderId,
          contractId: accountsReceivable.contractId,
          serviceOrderId: accountsReceivable.serviceOrderId,
          status: accountsReceivable.status,
          nfseStatus: accountsReceivable.nfseStatus,
        })
        .from(accountsReceivable)
        .where(
          and(
            eq(accountsReceivable.companyId, ctx.companyId),
            ne(accountsReceivable.status, "canceled"),
          ),
        ),
      db
        .select({ id: productInvoices.id, status: productInvoices.status })
        .from(productInvoices)
        .where(eq(productInvoices.companyId, ctx.companyId)),
    ]);

  const scopedOpps = opps.filter((o) => {
    if (filters?.pipelineId && o.pipelineId !== filters.pipelineId) return false;
    if (!canViewTeam && o.ownerUserId !== ctx.userId) return false;
    return true;
  });

  const periodOpps = scopedOpps.filter(
    (o) =>
      o.status === "open" ||
      (o.wonAt && o.wonAt >= since) ||
      (o.lostAt && o.lostAt >= since) ||
      o.createdAt >= since,
  );

  const stageById = new Map(stages.map((s) => [s.id, s] as const));
  const lossNameById = new Map(lossReasonRows.map((r) => [r.id, r.name] as const));
  const ownerNameById = new Map(memberRows.map((m) => [m.userId, m.name || m.email] as const));

  const openOpps = periodOpps.filter((o) => o.status === "open" && !o.isInboxLead);
  const wonOpps = periodOpps.filter((o) => o.status === "won");
  const lostOpps = periodOpps.filter((o) => o.status === "lost");

  const forecast = computeWeightedForecast(
    openOpps.map((o) => ({
      status: o.status,
      estimatedOneTimeAmount: o.estimatedOneTimeAmount,
      estimatedMrrAmount: o.estimatedMrrAmount,
      probabilityPercent: stageById.get(o.stageId)?.probabilityPercent ?? 0,
    })),
  );

  const wonOneTimeTotal = wonOpps.reduce(
    (acc, o) => acc + Number(o.estimatedOneTimeAmount || 0),
    0,
  );
  const wonMrrTotal = wonOpps.reduce((acc, o) => acc + Number(o.estimatedMrrAmount || 0), 0);
  const wonWithOneTime = wonOpps.filter((o) => Number(o.estimatedOneTimeAmount || 0) > 0).length;
  const wonWithMrr = wonOpps.filter((o) => Number(o.estimatedMrrAmount || 0) > 0).length;

  const closedTotal = wonOpps.length + lostOpps.length;
  const winRatePercent = closedTotal > 0 ? Math.round((wonOpps.length / closedTotal) * 100) : 0;

  const cycleDaysList = wonOpps
    .filter((o) => o.wonAt)
    .map((o) => Math.max(0, (o.wonAt!.getTime() - o.createdAt.getTime()) / (1000 * 60 * 60 * 24)));
  const avgSalesCycleDays =
    cycleDaysList.length > 0
      ? Number((cycleDaysList.reduce((a, b) => a + b, 0) / cycleDaysList.length).toFixed(1))
      : 0;

  const speedMinutes = periodOpps
    .filter((o) => o.firstContactAt)
    .map((o) => Math.max(0, (o.firstContactAt!.getTime() - o.createdAt.getTime()) / 60000))
    .sort((a, b) => a - b);
  const medianSpeedToLeadMinutes =
    speedMinutes.length > 0
      ? Math.round(speedMinutes[Math.floor(speedMinutes.length / 2)]!)
      : null;

  // Stage breakdown
  const openStages = stages
    .filter((s) => s.kind === "open" && (!filters?.pipelineId || s.pipelineId === filters.pipelineId))
    .sort((a, b) => a.position - b.position);

  const stageBreakdown = openStages.map((stage) => {
    const inStage = openOpps.filter((o) => o.stageId === stage.id);
    const stageForecast = computeWeightedForecast(
      inStage.map((o) => ({
        status: o.status,
        estimatedOneTimeAmount: o.estimatedOneTimeAmount,
        estimatedMrrAmount: o.estimatedMrrAmount,
        probabilityPercent: stage.probabilityPercent,
      })),
    );
    return {
      stageId: stage.id,
      stageName: stage.name,
      probabilityPercent: stage.probabilityPercent,
      count: inStage.length,
      grossOneTime: stageForecast.grossOneTime,
      weightedOneTime: stageForecast.weightedOneTime,
      grossMrr: stageForecast.grossMrr,
      weightedMrr: stageForecast.weightedMrr,
    };
  });

  // Loss reasons
  const lossMap = new Map<string, { count: number; lostValue: number }>();
  for (const o of lostOpps) {
    const name = o.lossReasonId ? (lossNameById.get(o.lossReasonId) ?? "Outro") : "Não informado";
    const cur = lossMap.get(name) ?? { count: 0, lostValue: 0 };
    cur.count += 1;
    cur.lostValue += Number(o.estimatedOneTimeAmount || 0) + Number(o.estimatedMrrAmount || 0);
    lossMap.set(name, cur);
  }
  const lossReasons = Array.from(lossMap.entries())
    .map(([reasonName, stats]) => ({ reasonName, ...stats }))
    .sort((a, b) => b.count - a.count);

  // Origins
  const originMap = new Map<string, { total: number; won: number; wonValue: number }>();
  for (const o of periodOpps) {
    const key = o.origin || "manual";
    const cur = originMap.get(key) ?? { total: 0, won: 0, wonValue: 0 };
    cur.total += 1;
    if (o.status === "won") {
      cur.won += 1;
      cur.wonValue += Number(o.estimatedOneTimeAmount || 0) + Number(o.estimatedMrrAmount || 0);
    }
    originMap.set(key, cur);
  }
  const origins = Array.from(originMap.entries())
    .map(([origin, s]) => ({
      origin,
      total: s.total,
      won: s.won,
      conversionRate: s.total > 0 ? Math.round((s.won / s.total) * 100) : 0,
      wonValue: s.wonValue,
    }))
    .sort((a, b) => b.wonValue - a.wonValue || b.total - a.total);

  // Owners
  const ownerMap = new Map<
    string,
    { ownerName: string; openCount: number; wonCount: number; lostCount: number; wonOneTime: number; wonMrr: number }
  >();
  for (const o of periodOpps) {
    const ownerId = o.ownerUserId ?? "unassigned";
    const ownerName = o.ownerUserId ? (ownerNameById.get(o.ownerUserId) ?? "Usuário") : "Sem responsável";
    const cur = ownerMap.get(ownerId) ?? {
      ownerName,
      openCount: 0,
      wonCount: 0,
      lostCount: 0,
      wonOneTime: 0,
      wonMrr: 0,
    };
    if (o.status === "open") cur.openCount += 1;
    if (o.status === "won") {
      cur.wonCount += 1;
      cur.wonOneTime += Number(o.estimatedOneTimeAmount || 0);
      cur.wonMrr += Number(o.estimatedMrrAmount || 0);
    }
    if (o.status === "lost") cur.lostCount += 1;
    ownerMap.set(ownerId, cur);
  }
  const owners = Array.from(ownerMap.entries())
    .map(([ownerId, stats]) => ({ ownerId, ...stats }))
    .sort((a, b) => b.wonOneTime + b.wonMrr - (a.wonOneTime + a.wonMrr));

  // Lead-to-Cash bridge
  const linksByOpp = new Map<string, (typeof linkRows)[number][]>();
  for (const l of linkRows) {
    const arr = linksByOpp.get(l.opportunityId) ?? [];
    arr.push(l);
    linksByOpp.set(l.opportunityId, arr);
  }
  const salesById = new Map(salesRows.map((s) => [s.id, s] as const));
  const osById = new Map(osRows.map((s) => [s.id, s] as const));
  const nfeStatusById = new Map(nfeRows.map((n) => [n.id, n.status] as const));

  let linkedClientCount = 0;
  let pendingRegistrationCount = 0;
  let withErpDocumentCount = 0;
  let invoicedCount = 0;
  let paidCount = 0;

  for (const opp of wonOpps) {
    if (opp.conversionStatus === "linked") linkedClientCount += 1;
    else pendingRegistrationCount += 1;

    const oppLinks = linksByOpp.get(opp.id) ?? [];
    if (oppLinks.length > 0) {
      withErpDocumentCount += 1;
      let hasInv = false;
      let hasPaid = false;

      for (const link of oppLinks) {
        if (link.targetType === "sales_order") {
          const order = salesById.get(link.targetId);
          if (
            order?.status === "invoiced" ||
            (order?.activeProductInvoiceId &&
              nfeStatusById.get(order.activeProductInvoiceId) === "authorized")
          ) {
            hasInv = true;
          }
          const ars = arRows.filter((a) => a.salesOrderId === link.targetId);
          if (ars.some((a) => a.status === "paid")) hasPaid = true;
        } else if (link.targetType === "contract") {
          const ars = arRows.filter((a) => a.contractId === link.targetId);
          if (ars.some((a) => a.nfseStatus === "authorized")) hasInv = true;
          if (ars.some((a) => a.status === "paid")) hasPaid = true;
        } else if (link.targetType === "service_order") {
          const os = osById.get(link.targetId);
          const ars = arRows.filter((a) => a.serviceOrderId === link.targetId);
          if (os?.status === "invoiced" || ars.some((a) => a.nfseStatus === "authorized")) {
            hasInv = true;
          }
          if (ars.some((a) => a.status === "paid")) hasPaid = true;
        }
      }

      if (hasInv) invoicedCount += 1;
      if (hasPaid) paidCount += 1;
    }
  }

  return {
    scope,
    summary: {
      openCount: openOpps.length,
      wonCount: wonOpps.length,
      lostCount: lostOpps.length,
      winRatePercent,
      grossOneTimePipeline: forecast.grossOneTime,
      weightedOneTimeForecast: forecast.weightedOneTime,
      grossMrrPipeline: forecast.grossMrr,
      weightedMrrForecast: forecast.weightedMrr,
      wonOneTimeTotal,
      wonMrrTotal,
      avgTicketOneTime: wonWithOneTime > 0 ? wonOneTimeTotal / wonWithOneTime : 0,
      avgTicketMrr: wonWithMrr > 0 ? wonMrrTotal / wonWithMrr : 0,
      avgSalesCycleDays,
      medianSpeedToLeadMinutes,
    },
    stageBreakdown,
    lossReasons,
    origins,
    owners,
    leadToCashBridge: {
      wonTotal: wonOpps.length,
      linkedClientCount,
      pendingRegistrationCount,
      withErpDocumentCount,
      invoicedCount,
      paidCount,
    },
  };
}
