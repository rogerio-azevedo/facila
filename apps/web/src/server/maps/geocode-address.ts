import "server-only";

export type GeocodeAddressFields = {
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
};

export type HereGeocodeItem = {
  title?: string;
  resultType?: string;
  address?: {
    label?: string;
    district?: string;
    city?: string;
    stateCode?: string;
  };
  position?: { lat: number; lng: number };
};

type HereGeocodeResponse = {
  items?: HereGeocodeItem[];
};

export type GeocodeBrazilianAddressResult =
  | {
      status: "ok";
      lat: number;
      lng: number;
      resultType: string | null;
      label: string | null;
    }
  | { status: "unconfigured" }
  | { status: "incomplete" }
  | { status: "not_found" }
  | { status: "error" };

const PLACEHOLDER_NUMBERS = new Set([
  "sn",
  "s/n",
  "s.n",
  "s.n.",
  "sem numero",
  "sem n",
  "sem nº",
  "naoinf",
  "nao informado",
  "nao informada",
  "n/a",
  "na",
  "-",
  "0",
]);

function normalizeToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

/**
 * Remove marcadores genéricos de número ausente ("S/N", "SN", "NAOINF", "0")
 * para evitar falsos negativos ou resultados fora da cidade na HERE API.
 */
export function sanitizeGeocodeNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_NUMBERS.has(normalizeToken(trimmed))) {
    return null;
  }
  return trimmed;
}

/**
 * Monta consulta de endereço puro para geocodificação no Brasil (sem dados pessoais/PII).
 */
export function buildBrazilianGeocodeQuery(
  input: GeocodeAddressFields,
  options?: { omitNumber?: boolean },
): string | null {
  const street = input.street?.trim() || null;
  const number = options?.omitNumber ? null : sanitizeGeocodeNumber(input.number);
  const neighborhood = input.neighborhood?.trim() || null;
  const city = input.city?.trim() || null;
  const state = input.state?.trim().toUpperCase() || null;
  const postalDigits = input.postalCode?.replace(/\D/g, "") ?? "";
  const postalCode = postalDigits.length === 8 ? postalDigits : null;

  const parts = [street, number, neighborhood, city, state, postalCode].filter(
    (part): part is string => Boolean(part),
  );

  if (parts.length < 2) {
    return null;
  }

  return parts.join(", ");
}

function isFiniteCoordinate(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Seleciona o primeiro candidato válido da HERE API respeitando a UF informada
 * (evita gravar coordenadas em outro estado quando o logradouro é ambíguo).
 */
export function pickMatchingHereItem(
  items: HereGeocodeItem[],
  expectedState?: string | null,
): HereGeocodeItem | null {
  const validItems = items.filter(
    (item) => item.position && isFiniteCoordinate(item.position.lat, item.position.lng),
  );
  if (validItems.length === 0) return null;

  const normalizedUf = expectedState?.trim().toUpperCase();
  if (!normalizedUf || normalizedUf.length !== 2) {
    return validItems[0] ?? null;
  }

  const exactUfMatch = validItems.find(
    (item) => item.address?.stateCode?.trim().toUpperCase() === normalizedUf,
  );
  if (exactUfMatch) {
    return exactUfMatch;
  }

  // Se a HERE devolveu stateCode em algum candidato e nenhum bate com a UF esperada, rejeita.
  const anyItemHasStateCode = validItems.some((item) => Boolean(item.address?.stateCode?.trim()));
  if (anyItemHasStateCode) {
    return null;
  }

  return validItems[0] ?? null;
}

async function queryHereGeocode(
  query: string,
  apiKey: string,
  expectedState: string | null | undefined,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<GeocodeBrazilianAddressResult> {
  const url = new URL("https://discover.search.hereapi.com/v1/geocode");
  url.searchParams.set("q", query);
  url.searchParams.set("in", "countryCode:BRA");
  url.searchParams.set("limit", "3");
  url.searchParams.set("apiKey", apiKey);

  try {
    const response = await fetchImpl(url.toString(), {
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) {
      return { status: "error" };
    }

    const data = (await response.json()) as HereGeocodeResponse;
    const match = pickMatchingHereItem(data.items ?? [], expectedState);
    if (!match?.position) {
      return { status: "not_found" };
    }

    return {
      status: "ok",
      lat: match.position.lat,
      lng: match.position.lng,
      resultType: match.resultType ?? null,
      label: match.address?.label ?? match.title ?? null,
    };
  } catch {
    return { status: "error" };
  }
}

/**
 * Geocodifica um endereço brasileiro via HERE API (apenas campos de endereço puro, sem PII).
 * Valida a UF retornada e, se o número informado não for encontrado, tenta novamente sem o número.
 */
export async function geocodeBrazilianAddress(
  input: GeocodeAddressFields,
  options?: {
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    apiKey?: string;
  },
): Promise<GeocodeBrazilianAddressResult> {
  const apiKey = options?.apiKey ?? process.env.HERE_API_KEY;
  if (!apiKey) {
    return { status: "unconfigured" };
  }

  const primaryQuery = buildBrazilianGeocodeQuery(input);
  if (!primaryQuery) {
    return { status: "incomplete" };
  }

  const timeoutMs = options?.timeoutMs ?? 4000;
  const fetchImpl = options?.fetchImpl ?? fetch;

  const firstAttempt = await queryHereGeocode(
    primaryQuery,
    apiKey,
    input.state,
    timeoutMs,
    fetchImpl,
  );

  if (firstAttempt.status !== "not_found") {
    return firstAttempt;
  }

  // Se havia número e não encontrou na UF esperada, tenta novamente sem o número
  if (sanitizeGeocodeNumber(input.number)) {
    const fallbackQuery = buildBrazilianGeocodeQuery(input, { omitNumber: true });
    if (fallbackQuery && fallbackQuery !== primaryQuery) {
      return queryHereGeocode(fallbackQuery, apiKey, input.state, timeoutMs, fetchImpl);
    }
  }

  return firstAttempt;
}
