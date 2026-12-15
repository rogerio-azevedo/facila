import "server-only";

import { and, desc, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";

import {
  classifyMapPinCategory,
  isValidCoordinatePair,
  type GeoCoordinates,
  type UnitMapPin,
} from "@/lib/geo-helpers";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  addresses,
  clients,
  companies,
  companyCrmSettings,
  companyMembers,
  contracts,
  crmAccounts,
  crmActivities,
  crmLocations,
  crmOpportunities,
  crmPipelineStages,
  salesOrders,
  users,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type UnitMapOwnerOption = {
  userId: string;
  name: string;
};

export type UnitMapData = {
  companyName: string;
  companyLogoUrl: string | null;
  crmEnabled: boolean;
  canManageClients: boolean;
  canManageCrm: boolean;
  canManageTeam: boolean;
  hasGeocoder: boolean;
  defaultCenter: GeoCoordinates | null;
  pins: UnitMapPin[];
  missingCoords: UnitMapPin[];
  owners: UnitMapOwnerOption[];
  cities: string[];
};

function formatAddressLabel(parts: Array<string | null | undefined>): string {
  const cleaned = parts.map((p) => p?.trim()).filter((p): p is string => Boolean(p));
  return cleaned.length > 0 ? cleaned.join(", ") : "Endereço não informado";
}

function formatCityKey(city: string | null | undefined, state: string | null | undefined): string | null {
  const c = city?.trim();
  if (!c) return null;
  const s = state?.trim().toUpperCase();
  return s ? `${c}/${s}` : c;
}

function formatIsoDateOnly(value: Date | null | undefined): string | null {
  if (!value || Number.isNaN(value.getTime())) return null;
  const year = value.getUTCFullYear();
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addUniqueServiceName(map: Map<string, string[]>, clientId: string, rawName: string | null | undefined) {
  const name = rawName?.trim();
  if (!name) return;
  const existing = map.get(clientId);
  if (!existing) {
    map.set(clientId, [name]);
    return;
  }
  if (!existing.some((item) => item.toLowerCase() === name.toLowerCase())) {
    existing.push(name);
  }
}

function recordEarliestDate(map: Map<string, Date>, clientId: string, candidate: Date | null | undefined) {
  if (!candidate || Number.isNaN(candidate.getTime())) return;
  const prev = map.get(clientId);
  if (!prev || candidate.getTime() < prev.getTime()) {
    map.set(clientId, candidate);
  }
}

/**
 * Carrega TODOS os clientes ativos da unidade (ERP) e os leads/prospects do CRM
 * para plotagem no mapa `/maps`, análise de proximidade e modo apresentação comercial.
 *
 * Regras de segurança e escopo:
 * - Multi-tenant estrito por `ctx.companyId`.
 * - Requer `clients:read` (bloqueia técnicos e usuários sem acesso comercial/backoffice).
 * - Todos os clientes não arquivados da unidade são exibidos (mesmo para `sales`, compatível com `clients:read`),
 *   sem expor valores financeiros, documentos fiscais ou e-mails.
 * - Leads do CRM respeitam `crmEnabled` e visibilidade por carteira (`crm:manage-team` vs próprio/sem dono).
 */
export async function loadUnitMapData(ctx: CompanyContext): Promise<UnitMapData> {
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  const canReadCrm = can(ctx, "crm:read");
  const canManageTeam = can(ctx, "crm:manage-team");
  const canManageClients = can(ctx, "clients:manage");
  const canManageCrm = can(ctx, "crm:manage-own");

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);

  const [
    companyRow,
    crmSettingsRow,
    clientRows,
    clientAddressRows,
    unitAddressRows,
    contractRows,
    recentSalesRows,
    accountRows,
    locationRows,
    openOppRows,
    stageRows,
    visitRows,
    memberRows,
  ] = await Promise.all([
    db
      .select({ name: companies.name, logoUrl: companies.logoUrl })
      .from(companies)
      .where(eq(companies.id, ctx.companyId))
      .limit(1),
    db
      .select({
        enabled: companyCrmSettings.enabled,
        inactiveClientDays: companyCrmSettings.inactiveClientDays,
      })
      .from(companyCrmSettings)
      .where(eq(companyCrmSettings.companyId, ctx.companyId))
      .limit(1),
    db
      .select({
        id: clients.id,
        name: clients.name,
        tradeName: clients.tradeName,
        personType: clients.personType,
        phone: clients.phone,
        createdAt: clients.createdAt,
      })
      .from(clients)
      .where(and(eq(clients.companyId, ctx.companyId), isNull(clients.archivedAt))),
    db
      .select({
        clientOwnerId: addresses.clientOwnerId,
        isPrimary: addresses.isPrimary,
        street: addresses.street,
        number: addresses.number,
        neighborhood: addresses.neighborhood,
        city: addresses.city,
        state: addresses.state,
        postalCode: addresses.postalCode,
        latitude: addresses.latitude,
        longitude: addresses.longitude,
      })
      .from(addresses)
      .where(and(eq(addresses.companyId, ctx.companyId), eq(addresses.ownerType, "client"))),
    db
      .select({
        latitude: addresses.latitude,
        longitude: addresses.longitude,
      })
      .from(addresses)
      .where(
        and(
          eq(addresses.companyId, ctx.companyId),
          inArray(addresses.ownerType, ["company", "issuer"]),
          isNotNull(addresses.latitude),
          isNotNull(addresses.longitude),
        ),
      )
      .limit(1),
    db
      .select({
        clientId: contracts.clientId,
        name: contracts.name,
        status: contracts.status,
        startDate: contracts.startDate,
      })
      .from(contracts)
      .where(and(eq(contracts.companyId, ctx.companyId), isNull(contracts.archivedAt))),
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
    canReadCrm
      ? db
          .select({
            id: crmAccounts.id,
            ownerUserId: crmAccounts.ownerUserId,
            clientId: crmAccounts.clientId,
            name: crmAccounts.name,
            tradeName: crmAccounts.tradeName,
            personType: crmAccounts.personType,
            segment: crmAccounts.segment,
            phone: crmAccounts.phone,
          })
          .from(crmAccounts)
          .where(and(eq(crmAccounts.companyId, ctx.companyId), isNull(crmAccounts.archivedAt)))
      : Promise.resolve([]),
    canReadCrm
      ? db
          .select({
            accountId: crmLocations.accountId,
            street: crmLocations.street,
            number: crmLocations.number,
            neighborhood: crmLocations.neighborhood,
            city: crmLocations.city,
            state: crmLocations.state,
            postalCode: crmLocations.postalCode,
            latitude: crmLocations.latitude,
            longitude: crmLocations.longitude,
            geocodeStatus: crmLocations.geocodeStatus,
          })
          .from(crmLocations)
          .where(and(eq(crmLocations.companyId, ctx.companyId), eq(crmLocations.isPrimary, true)))
      : Promise.resolve([]),
    canReadCrm
      ? db
          .select({
            id: crmOpportunities.id,
            accountId: crmOpportunities.accountId,
            stageId: crmOpportunities.stageId,
            title: crmOpportunities.title,
          })
          .from(crmOpportunities)
          .where(
            and(
              eq(crmOpportunities.companyId, ctx.companyId),
              eq(crmOpportunities.status, "open"),
              isNull(crmOpportunities.archivedAt),
            ),
          )
      : Promise.resolve([]),
    canReadCrm
      ? db
          .select({ id: crmPipelineStages.id, name: crmPipelineStages.name })
          .from(crmPipelineStages)
          .where(eq(crmPipelineStages.companyId, ctx.companyId))
      : Promise.resolve([]),
    canReadCrm
      ? db
          .select({ accountId: crmActivities.accountId, dueAt: crmActivities.dueAt })
          .from(crmActivities)
          .where(
            and(
              eq(crmActivities.companyId, ctx.companyId),
              eq(crmActivities.type, "visit"),
              eq(crmActivities.status, "pending"),
            ),
          )
      : Promise.resolve([]),
    canReadCrm
      ? db
          .select({ userId: companyMembers.userId, name: users.name, email: users.email })
          .from(companyMembers)
          .innerJoin(users, eq(users.id, companyMembers.userId))
          .where(eq(companyMembers.companyId, ctx.companyId))
      : Promise.resolve([]),
  ]);

  const company = companyRow[0];
  const crmSettings = crmSettingsRow[0];
  const crmEnabled = canReadCrm && (crmSettings ? crmSettings.enabled : true);
  const inactiveDays = crmSettings?.inactiveClientDays ?? 90;
  const inactiveCutoffMs = Date.now() - inactiveDays * 24 * 60 * 60 * 1000;

  const ownerNameMap = new Map(memberRows.map((m) => [m.userId, m.name || m.email] as const));
  const stageNameMap = new Map(stageRows.map((s) => [s.id, s.name] as const));

  const activeContractCountByClientId = new Map<string, number>();
  const pendingActivationClientIds = new Set<string>();
  const pendingSignatureClientIds = new Set<string>();
  const suspendedContractClientIds = new Set<string>();
  const draftContractClientIds = new Set<string>();
  const activeServicesByClientId = new Map<string, string[]>();
  const onboardingServicesByClientId = new Map<string, string[]>();
  const fallbackServicesByClientId = new Map<string, string[]>();
  const earliestActiveStartByClientId = new Map<string, Date>();
  const earliestOnboardingStartByClientId = new Map<string, Date>();

  for (const row of contractRows) {
    if (row.status === "active") {
      activeContractCountByClientId.set(
        row.clientId,
        (activeContractCountByClientId.get(row.clientId) ?? 0) + 1,
      );
      addUniqueServiceName(activeServicesByClientId, row.clientId, row.name);
      recordEarliestDate(earliestActiveStartByClientId, row.clientId, row.startDate);
    } else if (row.status === "pending_activation") {
      pendingActivationClientIds.add(row.clientId);
      addUniqueServiceName(onboardingServicesByClientId, row.clientId, row.name);
      recordEarliestDate(earliestOnboardingStartByClientId, row.clientId, row.startDate);
    } else if (row.status === "pending_signature") {
      pendingSignatureClientIds.add(row.clientId);
      addUniqueServiceName(fallbackServicesByClientId, row.clientId, row.name);
    } else if (row.status === "suspended") {
      suspendedContractClientIds.add(row.clientId);
      addUniqueServiceName(fallbackServicesByClientId, row.clientId, row.name);
    } else if (row.status === "draft") {
      draftContractClientIds.add(row.clientId);
      addUniqueServiceName(fallbackServicesByClientId, row.clientId, row.name);
    }
  }

  const primaryAddressByClientId = new Map<string, (typeof clientAddressRows)[number]>();
  for (const addr of clientAddressRows) {
    if (!addr.clientOwnerId) continue;
    const prev = primaryAddressByClientId.get(addr.clientOwnerId);
    if (!prev || (addr.isPrimary && !prev.isPrimary)) {
      primaryAddressByClientId.set(addr.clientOwnerId, addr);
    }
  }

  const lastSaleByClientId = new Map<string, Date>();
  for (const sale of recentSalesRows) {
    if (!lastSaleByClientId.has(sale.clientId)) {
      lastSaleByClientId.set(sale.clientId, sale.createdAt);
    }
  }

  const locationByAccountId = new Map(locationRows.map((loc) => [loc.accountId, loc] as const));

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

  const accountByClientId = new Map<string, (typeof accountRows)[number]>();
  if (crmEnabled) {
    for (const acc of accountRows) {
      if (acc.clientId) accountByClientId.set(acc.clientId, acc);
    }
  }

  const allItems: UnitMapPin[] = [];
  const visibleOwnersMap = new Map<string, string>();
  const citiesSet = new Set<string>();

  // 1) Clientes da Unidade (ERP)
  for (const client of clientRows) {
    const rawLinkedAcc = crmEnabled ? (accountByClientId.get(client.id) ?? null) : null;
    const canSeeLinkedCrm = Boolean(
      rawLinkedAcc &&
        (canManageTeam || !rawLinkedAcc.ownerUserId || rawLinkedAcc.ownerUserId === ctx.userId),
    );
    const linkedAcc = canSeeLinkedCrm ? rawLinkedAcc : null;

    const visitLoc = linkedAcc ? locationByAccountId.get(linkedAcc.id) : undefined;
    const erpAddr = primaryAddressByClientId.get(client.id);

    const hasValidVisitCoords = Boolean(
      visitLoc && isValidCoordinatePair(visitLoc.latitude, visitLoc.longitude),
    );
    const hasValidErpCoords = Boolean(
      erpAddr && isValidCoordinatePair(erpAddr.latitude, erpAddr.longitude),
    );

    const useVisit = hasValidVisitCoords;
    const latitude = useVisit
      ? (visitLoc?.latitude ?? null)
      : hasValidErpCoords
        ? (erpAddr?.latitude ?? null)
        : null;
    const longitude = useVisit
      ? (visitLoc?.longitude ?? null)
      : hasValidErpCoords
        ? (erpAddr?.longitude ?? null)
        : null;

    const activeSource = useVisit ? visitLoc : erpAddr;
    const street = activeSource?.street ?? erpAddr?.street ?? visitLoc?.street ?? null;
    const neighborhood =
      activeSource?.neighborhood ?? erpAddr?.neighborhood ?? visitLoc?.neighborhood ?? null;
    const city = activeSource?.city ?? erpAddr?.city ?? visitLoc?.city ?? null;
    const state = activeSource?.state ?? erpAddr?.state ?? visitLoc?.state ?? null;

    const addressLabel = useVisit
      ? formatAddressLabel([
          visitLoc?.street,
          visitLoc?.number,
          visitLoc?.neighborhood,
          visitLoc?.city,
          visitLoc?.state,
        ])
      : erpAddr
        ? formatAddressLabel([
            erpAddr.street,
            erpAddr.number,
            erpAddr.neighborhood,
            erpAddr.city,
            erpAddr.state,
          ])
        : "Sem endereço cadastrado";

    const activeContractCount = activeContractCountByClientId.get(client.id) ?? 0;
    const hasActiveContract = activeContractCount > 0;
    const hasPendingActivationContract = pendingActivationClientIds.has(client.id);
    const hasPendingSignatureContract = pendingSignatureClientIds.has(client.id);
    const hasSuspendedContract = suspendedContractClientIds.has(client.id);
    const hasDraftContract = draftContractClientIds.has(client.id);
    const contractServices =
      (hasActiveContract
        ? activeServicesByClientId.get(client.id)
        : hasPendingActivationContract
          ? onboardingServicesByClientId.get(client.id)
          : fallbackServicesByClientId.get(client.id)) ?? [];
    const clientSinceDate = hasActiveContract
      ? (earliestActiveStartByClientId.get(client.id) ?? client.createdAt)
      : hasPendingActivationContract
        ? (earliestOnboardingStartByClientId.get(client.id) ?? client.createdAt)
        : client.createdAt;
    const clientSinceIso = formatIsoDateOnly(clientSinceDate);
    const lastSaleAt = lastSaleByClientId.get(client.id) ?? null;
    const isInactiveClient =
      !hasActiveContract &&
      !hasPendingActivationContract &&
      !hasPendingSignatureContract &&
      !hasSuspendedContract &&
      (!lastSaleAt
        ? client.createdAt.getTime() < inactiveCutoffMs
        : lastSaleAt.getTime() < inactiveCutoffMs);

    const openOpp = linkedAcc ? openOppByAccountId.get(linkedAcc.id) : undefined;
    const ownerUserId = linkedAcc?.ownerUserId ?? null;
    const ownerName = ownerUserId ? (ownerNameMap.get(ownerUserId) ?? null) : null;
    if (ownerUserId && ownerName) {
      visibleOwnersMap.set(ownerUserId, ownerName);
    }

    const cityKey = formatCityKey(city, state);
    if (cityKey) citiesSet.add(cityKey);

    const canAutoGeocode =
      latitude === null &&
      longitude === null &&
      Boolean(erpAddr && erpAddr.street?.trim() && erpAddr.city?.trim() && erpAddr.state?.trim());

    allItems.push({
      id: `client:${client.id}`,
      layer: "client",
      category: classifyMapPinCategory({
        layer: "client",
        hasActiveContract,
        hasPendingActivationContract,
        hasPendingSignatureContract,
        isInactiveClient,
        hasOpenOpportunity: Boolean(openOpp),
      }),
      clientId: client.id,
      accountId: linkedAcc?.id ?? null,
      name: client.tradeName || client.name,
      personType: client.personType,
      segment: linkedAcc?.segment ?? null,
      phone: client.phone ?? linkedAcc?.phone ?? null,
      ownerUserId,
      ownerName,
      hasActiveContract,
      activeContractCount,
      hasPendingActivationContract,
      hasPendingSignatureContract,
      hasSuspendedContract,
      hasDraftContract,
      contractServices,
      clientSinceIso,
      npsScore: null,
      npsUpdatedAtIso: null,
      hasOpenOpportunity: Boolean(openOpp),
      openOpportunityId: openOpp?.id ?? null,
      openOpportunityTitle: openOpp?.title ?? null,
      openOpportunityStageName: openOpp ? (stageNameMap.get(openOpp.stageId) ?? null) : null,
      hasVisitToday: linkedAcc ? visitTodayAccountIds.has(linkedAcc.id) : false,
      isInactiveClient,
      street,
      neighborhood,
      city,
      state,
      addressLabel,
      addressSource: useVisit ? "visit" : "erp",
      latitude,
      longitude,
      geocodeStatus:
        latitude !== null && longitude !== null
          ? (visitLoc?.geocodeStatus ?? "resolved")
          : "pending",
      canAutoGeocode,
    });
  }

  // 2) Leads / Prospects do CRM (ainda não convertidos em cliente ERP)
  if (crmEnabled) {
    for (const acc of accountRows) {
      if (acc.clientId) continue;
      if (!canManageTeam && acc.ownerUserId && acc.ownerUserId !== ctx.userId) continue;

      const loc = locationByAccountId.get(acc.id);
      const openOpp = openOppByAccountId.get(acc.id);
      const hasValidCoords = Boolean(loc && isValidCoordinatePair(loc.latitude, loc.longitude));
      const latitude = hasValidCoords ? (loc?.latitude ?? null) : null;
      const longitude = hasValidCoords ? (loc?.longitude ?? null) : null;

      const ownerName = acc.ownerUserId ? (ownerNameMap.get(acc.ownerUserId) ?? null) : null;
      if (acc.ownerUserId && ownerName) {
        visibleOwnersMap.set(acc.ownerUserId, ownerName);
      }

      const cityKey = formatCityKey(loc?.city, loc?.state);
      if (cityKey) citiesSet.add(cityKey);

      const addressPartsCount = loc
        ? [loc.street, loc.number, loc.neighborhood, loc.city, loc.state, loc.postalCode].filter(
            (part) => part && part.trim().length > 0,
          ).length
        : 0;

      const canAutoGeocode =
        latitude === null &&
        longitude === null &&
        Boolean(loc && (loc.street?.trim() || loc.city?.trim()) && addressPartsCount >= 2);

      allItems.push({
        id: `lead:${acc.id}`,
        layer: "lead",
        category: classifyMapPinCategory({
          layer: "lead",
          hasActiveContract: false,
          isInactiveClient: false,
          hasOpenOpportunity: Boolean(openOpp),
        }),
        clientId: null,
        accountId: acc.id,
        name: acc.tradeName || acc.name,
        personType: acc.personType ?? null,
        segment: acc.segment ?? null,
        phone: acc.phone ?? null,
        ownerUserId: acc.ownerUserId,
        ownerName,
        hasActiveContract: false,
        activeContractCount: 0,
        hasPendingActivationContract: false,
        hasPendingSignatureContract: false,
        hasSuspendedContract: false,
        hasDraftContract: false,
        contractServices: [],
        clientSinceIso: null,
        npsScore: null,
        npsUpdatedAtIso: null,
        hasOpenOpportunity: Boolean(openOpp),
        openOpportunityId: openOpp?.id ?? null,
        openOpportunityTitle: openOpp?.title ?? null,
        openOpportunityStageName: openOpp ? (stageNameMap.get(openOpp.stageId) ?? null) : null,
        hasVisitToday: visitTodayAccountIds.has(acc.id),
        isInactiveClient: false,
        street: loc?.street ?? null,
        neighborhood: loc?.neighborhood ?? null,
        city: loc?.city ?? null,
        state: loc?.state ?? null,
        addressLabel: loc
          ? formatAddressLabel([loc.street, loc.number, loc.neighborhood, loc.city, loc.state])
          : "Sem endereço cadastrado",
        addressSource: "visit",
        latitude,
        longitude,
        geocodeStatus: loc?.geocodeStatus ?? "pending",
        canAutoGeocode,
      });
    }
  }

  allItems.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const pins: UnitMapPin[] = [];
  const missingCoords: UnitMapPin[] = [];

  for (const item of allItems) {
    if (isValidCoordinatePair(item.latitude, item.longitude)) {
      pins.push(item);
    } else {
      missingCoords.push(item);
    }
  }

  const unitAddr = unitAddressRows[0];
  const defaultCenter =
    unitAddr && isValidCoordinatePair(unitAddr.latitude, unitAddr.longitude)
      ? { latitude: unitAddr.latitude!, longitude: unitAddr.longitude! }
      : null;

  const owners = Array.from(visibleOwnersMap.entries())
    .map(([userId, name]) => ({ userId, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const cities = Array.from(citiesSet).sort((a, b) => a.localeCompare(b, "pt-BR"));

  return {
    companyName: company?.name ?? "Unidade",
    companyLogoUrl: company?.logoUrl ?? null,
    crmEnabled,
    canManageClients,
    canManageCrm,
    canManageTeam,
    hasGeocoder: Boolean(process.env.HERE_API_KEY),
    defaultCenter,
    pins,
    missingCoords,
    owners,
    cities,
  };
}
