export type GeoJsonPolygonFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: "Polygon";
      coordinates: Array<Array<[number, number]>>;
    };
  }>;
};

export type GeoJsonLineStringFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: "LineString";
      coordinates: Array<[number, number]>;
    };
  }>;
};

export type GeoJsonPointFeatureCollection = {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: Record<string, unknown>;
    geometry: {
      type: "Point";
      coordinates: [number, number];
    };
  }>;
};

export const EARTH_RADIUS_KM = 6371.0088;

export const PROXIMITY_RADIUS_OPTIONS_KM = [0.5, 1, 2, 5, 10, 25] as const;

export type UnitMapPinCategory =
  | "client_contract"
  | "client_onboarding"
  | "lead_negotiation"
  | "lead_prospect"
  | "client_no_contract"
  | "client_inactive";

export type UnitMapPin = {
  id: string;
  layer: "client" | "lead";
  category: UnitMapPinCategory;
  clientId: string | null;
  accountId: string | null;
  name: string;
  personType: "individual" | "organization" | null;
  segment: string | null;
  phone: string | null;
  ownerUserId: string | null;
  ownerName: string | null;
  hasActiveContract: boolean;
  activeContractCount: number;
  hasPendingActivationContract: boolean;
  hasPendingSignatureContract: boolean;
  hasSuspendedContract: boolean;
  hasDraftContract: boolean;
  contractServices: string[];
  clientSinceIso: string | null;
  npsScore: number | null;
  npsUpdatedAtIso: string | null;
  hasOpenOpportunity: boolean;
  openOpportunityId: string | null;
  openOpportunityTitle: string | null;
  openOpportunityStageName: string | null;
  hasVisitToday: boolean;
  isInactiveClient: boolean;
  street: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  addressLabel: string;
  addressSource: "visit" | "erp";
  latitude: number | null;
  longitude: number | null;
  geocodeStatus: string;
  canAutoGeocode: boolean;
};

export type GeoCoordinates = {
  latitude: number;
  longitude: number;
};

export type NearbyClientItem = {
  pin: UnitMapPin;
  distanceKm: number;
};

export type NearbyClientsSummary = {
  clients: NearbyClientItem[];
  totalCount: number;
  contractCount: number;
  onboardingCount: number;
  closestDistanceKm: number | null;
  neighborhoods: string[];
};

export type MapClusterNode =
  | {
      kind: "pin";
      id: string;
      pin: UnitMapPin;
    }
  | {
      kind: "cluster";
      id: string;
      latitude: number;
      longitude: number;
      count: number;
      clientCount: number;
      leadCount: number;
      contractCount: number;
      pins: UnitMapPin[];
    };

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function isValidCoordinatePair(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Calcula a distância geodésica em quilômetros entre dois pontos usando Haversine.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const radLat1 = toRadians(lat1);
  const radLat2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(radLat1) * Math.cos(radLat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_KM * c;
}

/**
 * Formata distância em km para leitura natural em português brasileiro.
 */
export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "—";
  if (km < 1) {
    const meters = Math.round(km * 1000);
    if (meters < 10) return "< 10 m";
    return `${meters} m`;
  }
  if (km < 10) {
    return `${km.toFixed(1).replace(".", ",")} km`;
  }
  return `${Math.round(km)} km`;
}

/**
 * Formata o raio de busca para pills e títulos (ex.: "500 m", "2 km").
 */
export function formatRadiusLabel(radiusKm: number): string {
  if (radiusKm < 1) {
    return `${Math.round(radiusKm * 1000)} m`;
  }
  const formatted = Number.isInteger(radiusKm)
    ? String(radiusKm)
    : radiusKm.toFixed(1).replace(".", ",");
  return `${formatted} km`;
}

export type NpsClassification = {
  zone: "promoter" | "passive" | "detractor";
  label: string;
  formatted: string;
};

const PT_BR_SHORT_MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
] as const;

/**
 * Formata o tempo de relacionamento do cliente para exibição no card do pino e apresentações.
 * Ex.: "Desde mar/2020 · 6 anos" ou "Previsão jan/2026" para contratos em implantação.
 */
export function formatClientTenureLabel(
  clientSinceIso: string | null | undefined,
  options?: { isOnboarding?: boolean; now?: Date },
): string | null {
  if (!clientSinceIso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(clientSinceIso.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (!Number.isInteger(year) || monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) {
    return null;
  }

  const monthLabel = PT_BR_SHORT_MONTHS[monthIdx]!;
  const dateTag = `${monthLabel}/${year}`;
  const now = options?.now ?? new Date();
  const totalMonths = (now.getFullYear() - year) * 12 + (now.getMonth() - monthIdx);

  if (options?.isOnboarding) {
    return totalMonths < 0 ? `Início previsto: ${dateTag}` : `Contrato desde ${dateTag}`;
  }

  if (totalMonths < 1) {
    return `Desde ${dateTag}`;
  }
  if (totalMonths < 12) {
    return `Desde ${dateTag} · ${totalMonths} ${totalMonths === 1 ? "mês" : "meses"}`;
  }
  const years = Math.floor(totalMonths / 12);
  return `Desde ${dateTag} · ${years} ${years === 1 ? "ano" : "anos"}`;
}

/**
 * Classifica a nota NPS (0 a 10) em Promotor (9–10), Neutro (7–8) ou Detrator (0–6).
 */
export function classifyNpsScore(score: number | null | undefined): NpsClassification | null {
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 10) {
    return null;
  }

  const formatted = Number.isInteger(score)
    ? String(score)
    : score.toFixed(1).replace(".", ",");

  if (score >= 9) {
    return { zone: "promoter", label: "Promotor", formatted };
  }
  if (score >= 7) {
    return { zone: "passive", label: "Neutro", formatted };
  }
  return { zone: "detractor", label: "Detrator", formatted };
}

/**
 * Classifica o registro em uma categoria visual única para ícone e cor no mapa.
 */
export function classifyMapPinCategory(params: {
  layer: "client" | "lead";
  hasActiveContract: boolean;
  hasPendingActivationContract?: boolean;
  hasPendingSignatureContract?: boolean;
  isInactiveClient: boolean;
  hasOpenOpportunity: boolean;
}): UnitMapPinCategory {
  if (params.layer === "client") {
    if (params.hasActiveContract) return "client_contract";
    if (params.hasPendingActivationContract) return "client_onboarding";
    if (params.hasPendingSignatureContract) return "lead_negotiation";
    if (params.isInactiveClient) return "client_inactive";
    return "client_no_contract";
  }

  return params.hasOpenOpportunity ? "lead_negotiation" : "lead_prospect";
}

/**
 * Gera um polígono GeoJSON representando um círculo geodésico exato em torno do ponto central.
 */
export function createGeodesicCircleGeoJson(
  centerLng: number,
  centerLat: number,
  radiusKm: number,
  steps = 64,
): GeoJsonPolygonFeatureCollection {
  const angularDistance = Math.max(0.001, radiusKm) / EARTH_RADIUS_KM;
  const lat1 = toRadians(centerLat);
  const lng1 = toRadians(centerLng);
  const coordinates: [number, number][] = [];

  for (let i = 0; i <= steps; i += 1) {
    const bearing = (i / steps) * 2 * Math.PI;
    const sinLat2 =
      Math.sin(lat1) * Math.cos(angularDistance) +
      Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing);
    const lat2 = Math.asin(Math.max(-1, Math.min(1, sinLat2)));
    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
        Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
      );

    coordinates.push([toDegrees(lng2), toDegrees(lat2)]);
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { radiusKm },
        geometry: {
          type: "Polygon",
          coordinates: [coordinates],
        },
      },
    ],
  };
}

/**
 * Gera linhas GeoJSON ligando o ponto focal aos clientes próximos dentro do raio.
 */
export function createProximityLinesGeoJson(
  centerLng: number,
  centerLat: number,
  targets: Array<{ id: string; latitude: number; longitude: number }>,
): GeoJsonLineStringFeatureCollection {
  return {
    type: "FeatureCollection",
    features: targets.map((target) => ({
      type: "Feature",
      properties: { id: target.id },
      geometry: {
        type: "LineString",
        coordinates: [
          [centerLng, centerLat],
          [target.longitude, target.latitude],
        ],
      },
    })),
  };
}

/**
 * Gera um ponto GeoJSON simples para realce opcional no mapa.
 */
export function createCenterPointGeoJson(
  centerLng: number,
  centerLat: number,
): GeoJsonPointFeatureCollection {
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "Point",
          coordinates: [centerLng, centerLat],
        },
      },
    ],
  };
}

/**
 * Calcula bounding box [[minLng, minLat], [maxLng, maxLat]] para enquadrar um conjunto de pontos.
 */
export function computeBoundsForPoints(
  points: GeoCoordinates[],
): [[number, number], [number, number]] | null {
  if (points.length === 0) return null;

  let minLat = points[0]!.latitude;
  let maxLat = points[0]!.latitude;
  let minLng = points[0]!.longitude;
  let maxLng = points[0]!.longitude;

  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i]!;
    if (pt.latitude < minLat) minLat = pt.latitude;
    if (pt.latitude > maxLat) maxLat = pt.latitude;
    if (pt.longitude < minLng) minLng = pt.longitude;
    if (pt.longitude > maxLng) maxLng = pt.longitude;
  }

  // Evita bbox degenerado quando há apenas 1 ponto ou pontos idênticos
  const minDelta = 0.008;
  if (maxLat - minLat < minDelta) {
    minLat -= minDelta / 2;
    maxLat += minDelta / 2;
  }
  if (maxLng - minLng < minDelta) {
    minLng -= minDelta / 2;
    maxLng += minDelta / 2;
  }

  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

/**
 * Calcula bounding box [[minLng, minLat], [maxLng, maxLat]] para enquadrar o círculo de raio.
 */
export function computeBoundsForCircle(
  centerLat: number,
  centerLng: number,
  radiusKm: number,
): [[number, number], [number, number]] {
  const paddedKm = Math.max(0.25, radiusKm * 1.18);
  const latDelta = paddedKm / 110.574;
  const cosLat = Math.max(0.15, Math.cos(toRadians(centerLat)));
  const lngDelta = paddedKm / (111.32 * cosLat);

  return [
    [centerLng - lngDelta, centerLat - latDelta],
    [centerLng + lngDelta, centerLat + latDelta],
  ];
}

/**
 * Encontra todos os clientes ativos dentro de `radiusKm` do ponto de referência,
 * ordenados do mais próximo ao mais distante.
 */
export function computeNearbyClients(
  origin: GeoCoordinates,
  pins: UnitMapPin[],
  radiusKm: number,
  options?: {
    excludeId?: string | null;
    includeInactive?: boolean;
    onlyContractOrOnboarding?: boolean;
  },
): NearbyClientsSummary {
  const includeInactive = options?.includeInactive ?? false;
  const onlyContractOrOnboarding = options?.onlyContractOrOnboarding ?? false;
  const excludeId = options?.excludeId ?? null;
  const matches: NearbyClientItem[] = [];
  const neighborhoodCounts = new Map<string, number>();
  let contractCount = 0;
  let onboardingCount = 0;

  for (const pin of pins) {
    if (pin.layer !== "client") continue;
    if (excludeId && pin.id === excludeId) continue;
    if (onlyContractOrOnboarding) {
      if (pin.category !== "client_contract" && pin.category !== "client_onboarding") continue;
    } else if (!includeInactive && pin.isInactiveClient) {
      continue;
    }
    if (!isValidCoordinatePair(pin.latitude, pin.longitude)) continue;

    const distanceKm = haversineDistanceKm(
      origin.latitude,
      origin.longitude,
      pin.latitude!,
      pin.longitude!,
    );

    if (distanceKm <= radiusKm) {
      matches.push({ pin, distanceKm });
      if (pin.hasActiveContract) contractCount += 1;
      else if (pin.hasPendingActivationContract) onboardingCount += 1;
      if (pin.neighborhood && pin.neighborhood.trim()) {
        const key = pin.neighborhood.trim();
        neighborhoodCounts.set(key, (neighborhoodCounts.get(key) ?? 0) + 1);
      }
    }
  }

  matches.sort((a, b) => a.distanceKm - b.distanceKm);

  const neighborhoods = Array.from(neighborhoodCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR"))
    .slice(0, 4)
    .map(([name]) => name);

  return {
    clients: matches,
    totalCount: matches.length,
    contractCount,
    onboardingCount,
    closestDistanceKm: matches[0]?.distanceKm ?? null,
    neighborhoods,
  };
}

/**
 * Agrupamento leve em grade espacial para manter o mapa fluido mesmo com centenas/milhares de pinos.
 * Nunca agrupa pinos explicitamente protegidos (ex.: pino selecionado ou dentro do raio em foco).
 */
export function clusterMapPins(
  pins: UnitMapPin[],
  zoom: number,
  options?: {
    enabled?: boolean;
    minPinsToCluster?: number;
    maxClusterZoom?: number;
    pinnedIds?: ReadonlySet<string>;
  },
): MapClusterNode[] {
  const enabled = options?.enabled ?? true;
  const minPinsToCluster = options?.minPinsToCluster ?? 80;
  const maxClusterZoom = options?.maxClusterZoom ?? 13.5;
  const pinnedIds = options?.pinnedIds;

  const geoPins = pins.filter((pin) => isValidCoordinatePair(pin.latitude, pin.longitude));
  if (!enabled || geoPins.length < minPinsToCluster || zoom >= maxClusterZoom) {
    return geoPins.map((pin) => ({ kind: "pin", id: pin.id, pin }));
  }

  // Tamanho da célula em graus ajustado pelo nível de zoom (Web Mercator ~ 52px de célula)
  const cellDegrees = 360 / (Math.pow(2, zoom) * 5.2);
  const buckets = new Map<string, UnitMapPin[]>();
  const nodes: MapClusterNode[] = [];

  for (const pin of geoPins) {
    if (pinnedIds?.has(pin.id)) {
      nodes.push({ kind: "pin", id: pin.id, pin });
      continue;
    }

    const gx = Math.floor((pin.longitude! + 180) / cellDegrees);
    const gy = Math.floor((pin.latitude! + 90) / cellDegrees);
    const key = `${gx}:${gy}`;
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push(pin);
    } else {
      buckets.set(key, [pin]);
    }
  }

  for (const [key, group] of buckets.entries()) {
    if (group.length === 1) {
      const single = group[0]!;
      nodes.push({ kind: "pin", id: single.id, pin: single });
      continue;
    }

    let latSum = 0;
    let lngSum = 0;
    let clientCount = 0;
    let leadCount = 0;
    let contractCount = 0;

    for (const pin of group) {
      latSum += pin.latitude!;
      lngSum += pin.longitude!;
      if (pin.layer === "client") {
        clientCount += 1;
        if (pin.hasActiveContract) contractCount += 1;
      } else {
        leadCount += 1;
      }
    }

    nodes.push({
      kind: "cluster",
      id: `cluster:${key}`,
      latitude: latSum / group.length,
      longitude: lngSum / group.length,
      count: group.length,
      clientCount,
      leadCount,
      contractCount,
      pins: group,
    });
  }

  return nodes;
}
