import { describe, expect, it } from "vitest";

import {
  classifyMapPinCategory,
  classifyNpsScore,
  clusterMapPins,
  computeBoundsForCircle,
  computeBoundsForPoints,
  computeNearbyClients,
  createGeodesicCircleGeoJson,
  createProximityLinesGeoJson,
  formatClientTenureLabel,
  formatDistanceKm,
  formatRadiusLabel,
  haversineDistanceKm,
  isValidCoordinatePair,
  type UnitMapPin,
} from "@/lib/geo-helpers";

function makePin(overrides: Partial<UnitMapPin>): UnitMapPin {
  const layer = overrides.layer ?? "client";
  const hasActiveContract = overrides.hasActiveContract ?? false;
  const hasPendingActivationContract = overrides.hasPendingActivationContract ?? false;
  const hasPendingSignatureContract = overrides.hasPendingSignatureContract ?? false;
  const hasSuspendedContract = overrides.hasSuspendedContract ?? false;
  const hasDraftContract = overrides.hasDraftContract ?? false;
  const isInactiveClient = overrides.isInactiveClient ?? false;
  const hasOpenOpportunity = overrides.hasOpenOpportunity ?? false;

  return {
    id: overrides.id ?? "client:1",
    layer,
    category:
      overrides.category ??
      classifyMapPinCategory({
        layer,
        hasActiveContract,
        hasPendingActivationContract,
        hasPendingSignatureContract,
        isInactiveClient,
        hasOpenOpportunity,
      }),
    clientId: layer === "client" ? "c1" : null,
    accountId: layer === "lead" ? "a1" : null,
    name: overrides.name ?? "Cliente Teste",
    personType: "organization",
    segment: null,
    phone: null,
    ownerUserId: null,
    ownerName: null,
    hasActiveContract,
    activeContractCount: hasActiveContract ? 1 : 0,
    hasPendingActivationContract,
    hasPendingSignatureContract,
    hasSuspendedContract,
    hasDraftContract,
    contractServices: overrides.contractServices ?? [],
    clientSinceIso: overrides.clientSinceIso ?? null,
    npsScore: overrides.npsScore ?? null,
    npsUpdatedAtIso: overrides.npsUpdatedAtIso ?? null,
    hasOpenOpportunity,
    openOpportunityId: null,
    openOpportunityTitle: null,
    openOpportunityStageName: null,
    hasVisitToday: false,
    isInactiveClient,
    street: "Av. Central",
    neighborhood: overrides.neighborhood ?? "Centro",
    city: "Cuiabá",
    state: "MT",
    addressLabel: "Av. Central, 100, Centro, Cuiabá, MT",
    addressSource: layer === "client" ? "erp" : "visit",
    latitude: overrides.latitude ?? -15.6014,
    longitude: overrides.longitude ?? -56.0979,
    geocodeStatus: "resolved",
    canAutoGeocode: false,
    ...overrides,
  };
}

describe("geo-helpers", () => {
  it("computes accurate Haversine distances between Brazilian coordinates", () => {
    // Cuiabá Praça Alencastro -> Pantanal Shopping (~4.2 km)
    const dist = haversineDistanceKm(-15.601, -56.0974, -15.5699, -56.0731);
    expect(dist).toBeGreaterThan(3.8);
    expect(dist).toBeLessThan(4.8);

    // Same point is 0 km
    expect(haversineDistanceKm(-15.6, -56.1, -15.6, -56.1)).toBe(0);
  });

  it("formats distances and radius labels cleanly in pt-BR", () => {
    expect(formatDistanceKm(0.005)).toBe("< 10 m");
    expect(formatDistanceKm(0.35)).toBe("350 m");
    expect(formatDistanceKm(2.46)).toBe("2,5 km");
    expect(formatDistanceKm(14.8)).toBe("15 km");

    expect(formatRadiusLabel(0.5)).toBe("500 m");
    expect(formatRadiusLabel(1)).toBe("1 km");
    expect(formatRadiusLabel(2.5)).toBe("2,5 km");
  });

  it("formats client tenure and classifies NPS scores accurately", () => {
    const refNow = new Date(2026, 11, 15); // dez/2026
    expect(formatClientTenureLabel("2020-03-16", { now: refNow })).toBe("Desde mar/2020 · 6 anos");
    expect(formatClientTenureLabel("2025-11-01", { now: refNow })).toBe("Desde nov/2025 · 1 ano");
    expect(formatClientTenureLabel("2026-08-10", { now: refNow })).toBe("Desde ago/2026 · 4 meses");
    expect(
      formatClientTenureLabel("2027-02-01", { isOnboarding: true, now: refNow }),
    ).toBe("Início previsto: fev/2027");
    expect(formatClientTenureLabel(null, { now: refNow })).toBeNull();

    expect(classifyNpsScore(9.5)).toEqual({ zone: "promoter", label: "Promotor", formatted: "9,5" });
    expect(classifyNpsScore(10)).toEqual({ zone: "promoter", label: "Promotor", formatted: "10" });
    expect(classifyNpsScore(8)).toEqual({ zone: "passive", label: "Neutro", formatted: "8" });
    expect(classifyNpsScore(5)).toEqual({ zone: "detractor", label: "Detrator", formatted: "5" });
    expect(classifyNpsScore(null)).toBeNull();
    expect(classifyNpsScore(11)).toBeNull();
  });

  it("validates coordinate ranges strictly", () => {
    expect(isValidCoordinatePair(-15.6, -56.1)).toBe(true);
    expect(isValidCoordinatePair(null, -56.1)).toBe(false);
    expect(isValidCoordinatePair(95, -56.1)).toBe(false);
    expect(isValidCoordinatePair(-15.6, 200)).toBe(false);
    expect(isValidCoordinatePair(Number.NaN, -56.1)).toBe(false);
  });

  it("classifies client and lead pins into distinct categories", () => {
    expect(
      classifyMapPinCategory({
        layer: "client",
        hasActiveContract: true,
        isInactiveClient: false,
        hasOpenOpportunity: false,
      }),
    ).toBe("client_contract");

    expect(
      classifyMapPinCategory({
        layer: "client",
        hasActiveContract: false,
        hasPendingActivationContract: true,
        isInactiveClient: false,
        hasOpenOpportunity: false,
      }),
    ).toBe("client_onboarding");

    expect(
      classifyMapPinCategory({
        layer: "client",
        hasActiveContract: false,
        hasPendingSignatureContract: true,
        isInactiveClient: false,
        hasOpenOpportunity: false,
      }),
    ).toBe("lead_negotiation");

    expect(
      classifyMapPinCategory({
        layer: "client",
        hasActiveContract: false,
        isInactiveClient: false,
        hasOpenOpportunity: true,
      }),
    ).toBe("client_no_contract");

    expect(
      classifyMapPinCategory({
        layer: "client",
        hasActiveContract: false,
        isInactiveClient: true,
        hasOpenOpportunity: false,
      }),
    ).toBe("client_inactive");

    expect(
      classifyMapPinCategory({
        layer: "lead",
        hasActiveContract: false,
        isInactiveClient: false,
        hasOpenOpportunity: true,
      }),
    ).toBe("lead_negotiation");

    expect(
      classifyMapPinCategory({
        layer: "lead",
        hasActiveContract: false,
        isInactiveClient: false,
        hasOpenOpportunity: false,
      }),
    ).toBe("lead_prospect");
  });

  it("generates closed geodesic circle GeoJSON with accurate radial distance", () => {
    const centerLat = -15.6014;
    const centerLng = -56.0979;
    const radiusKm = 2;
    const fc = createGeodesicCircleGeoJson(centerLng, centerLat, radiusKm, 64);

    expect(fc.features).toHaveLength(1);
    const ring = fc.features[0]!.geometry.coordinates[0]!;
    expect(ring).toHaveLength(65);
    expect(ring[0]).toEqual(ring[ring.length - 1]);

    // Check several vertices are ~2 km away
    for (const idx of [0, 16, 32, 48]) {
      const [lng, lat] = ring[idx]!;
      const d = haversineDistanceKm(centerLat, centerLng, lat, lng);
      expect(d).toBeCloseTo(radiusKm, 1);
    }
  });

  it("creates proximity connection lines GeoJSON", () => {
    const fc = createProximityLinesGeoJson(-56.1, -15.6, [
      { id: "client:1", latitude: -15.605, longitude: -56.095 },
    ]);
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0]!.geometry.coordinates).toEqual([
      [-56.1, -15.6],
      [-56.095, -15.605],
    ]);
  });

  it("computes nearby active clients sorted by distance and respects inactive/lead exclusions", () => {
    const leadOrigin = { latitude: -15.6014, longitude: -56.0979 };
    const pins: UnitMapPin[] = [
      makePin({
        id: "lead:focus",
        layer: "lead",
        latitude: -15.6014,
        longitude: -56.0979,
      }),
      makePin({
        id: "client:near-contract",
        name: "Farmácia Central",
        hasActiveContract: true,
        neighborhood: "Centro",
        latitude: -15.603, // ~180 m
        longitude: -56.0979,
      }),
      makePin({
        id: "client:mid-active",
        name: "Mercado Norte",
        hasActiveContract: false,
        neighborhood: "Alvorada",
        latitude: -15.61, // ~960 m
        longitude: -56.0979,
      }),
      makePin({
        id: "client:near-inactive",
        name: "Loja Antiga",
        isInactiveClient: true,
        neighborhood: "Centro",
        latitude: -15.602, // ~70 m
        longitude: -56.0979,
      }),
      makePin({
        id: "client:far",
        name: "Indústria Distante",
        hasActiveContract: true,
        neighborhood: "Distrito Industrial",
        latitude: -15.72, // ~13 km
        longitude: -56.0979,
      }),
      makePin({
        id: "lead:other",
        layer: "lead",
        latitude: -15.6025,
        longitude: -56.0979,
      }),
    ];

    const summary = computeNearbyClients(leadOrigin, pins, 2);
    expect(summary.totalCount).toBe(2);
    expect(summary.contractCount).toBe(1);
    expect(summary.clients.map((item) => item.pin.id)).toEqual([
      "client:near-contract",
      "client:mid-active",
    ]);
    expect(summary.closestDistanceKm).toBeLessThan(0.25);
    expect(summary.neighborhoods).toEqual(["Alvorada", "Centro"]);

    // Including inactive clients finds the 3rd client too
    const withInactive = computeNearbyClients(leadOrigin, pins, 2, { includeInactive: true });
    expect(withInactive.totalCount).toBe(3);
    expect(withInactive.clients[0]!.pin.id).toBe("client:near-inactive");

    // Presentation mode with contracts includes contract + onboarding and excludes no-contract alerts
    const presentationPins: UnitMapPin[] = [
      ...pins,
      makePin({
        id: "client:onboarding",
        name: "Vizzo Empreendimento",
        hasPendingActivationContract: true,
        neighborhood: "Centro",
        latitude: -15.604,
        longitude: -56.0979,
      }),
    ];
    const presentationSummary = computeNearbyClients(leadOrigin, presentationPins, 2, {
      onlyContractOrOnboarding: true,
    });
    expect(presentationSummary.totalCount).toBe(2);
    expect(presentationSummary.contractCount).toBe(1);
    expect(presentationSummary.onboardingCount).toBe(1);
    expect(presentationSummary.clients.map((item) => item.pin.id)).toEqual([
      "client:near-contract",
      "client:onboarding",
    ]);
  });

  it("computes non-degenerate bounds for points and circles", () => {
    const single = computeBoundsForPoints([{ latitude: -15.6, longitude: -56.1 }]);
    expect(single).not.toBeNull();
    expect(single![1][0]).toBeGreaterThan(single![0][0]);
    expect(single![1][1]).toBeGreaterThan(single![0][1]);

    const circleBounds = computeBoundsForCircle(-15.6, -56.1, 2);
    expect(circleBounds[0][0]).toBeLessThan(-56.1);
    expect(circleBounds[1][0]).toBeGreaterThan(-56.1);
    expect(circleBounds[0][1]).toBeLessThan(-15.6);
    expect(circleBounds[1][1]).toBeGreaterThan(-15.6);
  });

  it("clusters dense pins at low zoom while preserving pinned focus IDs", () => {
    const densePins: UnitMapPin[] = Array.from({ length: 100 }, (_, i) =>
      makePin({
        id: i === 0 ? "lead:focus" : `client:${i}`,
        layer: i === 0 ? "lead" : "client",
        hasActiveContract: i % 2 === 0,
        latitude: -15.6 + (i % 5) * 0.0005,
        longitude: -56.1 + Math.floor(i / 20) * 0.0005,
      }),
    );

    const pinned = new Set(["lead:focus"]);
    const clustered = clusterMapPins(densePins, 10, { pinnedIds: pinned });
    expect(clustered.some((node) => node.kind === "pin" && node.id === "lead:focus")).toBe(true);
    expect(clustered.some((node) => node.kind === "cluster")).toBe(true);
    const totalRepresented = clustered.reduce(
      (acc, node) => acc + (node.kind === "cluster" ? node.count : 1),
      0,
    );
    expect(totalRepresented).toBe(100);

    // High zoom disables clustering
    const unclustered = clusterMapPins(densePins, 15, { pinnedIds: pinned });
    expect(unclustered).toHaveLength(100);
    expect(unclustered.every((node) => node.kind === "pin")).toBe(true);
  });
});
