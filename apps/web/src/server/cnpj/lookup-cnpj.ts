import "server-only";

import { buildCnaeTaxSuggestion, type CnaeTaxSuggestion } from "@/lib/cnae-tax-intelligence";
import { digitsOnly, isValidCnpj } from "@/lib/validate-document";
import { ensureCnaeCode } from "@/server/dal/cnae-codes";
import { findMunicipalityByNameAndUf, getMunicipalityByIbge } from "@/server/dal/municipalities";
import {
  getNationalServiceCodeByCode,
  searchNationalServiceCodes,
} from "@/server/dal/national-service-codes";

export type PublicCnpjCnae = {
  code: string;
  description: string;
  isPrimary: boolean;
  taxSuggestion: CnaeTaxSuggestion;
};

export type PublicCnpjLookupData = {
  source: "cnpja" | "brasilapi";
  cnpj: string;
  legalName: string;
  tradeName: string;
  statusText: string;
  email: string;
  phone: string;
  opSimpNac: "1" | "2" | "3";
  regApTribSn: "1" | "";
  codMunicipioIbge: string;
  municipalityLabel: string;
  address: {
    street: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    postalCode: string;
    codMunicipioIbge: string;
  };
  cnaes: PublicCnpjCnae[];
};

type RawCnpjProfile = {
  source: "cnpja" | "brasilapi";
  cnpj: string;
  legalName: string;
  tradeName: string;
  statusText: string;
  email: string;
  phone: string;
  isSimples: boolean;
  isMei: boolean;
  ibgeCode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
  cnaes: Array<{ code: string; description: string; isPrimary: boolean }>;
};

const FETCH_TIMEOUT_MS = 6000;

function normalizeCnaeDigits(code: number | string | null | undefined): string {
  const digits = String(code ?? "").replace(/\D/g, "");
  return digits.length === 7 ? digits : digits.padStart(7, "0").slice(0, 7);
}

function cleanText(value?: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

function formatStreetType(type?: string | null, street?: string | null): string {
  const cleanType = cleanText(type);
  const cleanStreet = cleanText(street);
  if (!cleanStreet) return "";
  if (!cleanType) return cleanStreet;
  if (cleanStreet.toUpperCase().startsWith(cleanType.toUpperCase())) {
    return cleanStreet;
  }
  return `${cleanType} ${cleanStreet}`;
}

async function fetchFromCnpja(cnpj: string): Promise<RawCnpjProfile | null> {
  const response = await fetch(`https://open.cnpja.com/office/${cnpj}`, {
    headers: { Accept: "application/json", "User-Agent": "Facila/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    taxId?: string;
    alias?: string | null;
    status?: { text?: string };
    company?: {
      name?: string;
      simples?: { optant?: boolean | null };
      simei?: { optant?: boolean | null };
    };
    address?: {
      municipality?: number | string | null;
      street?: string | null;
      number?: string | null;
      details?: string | null;
      district?: string | null;
      city?: string | null;
      state?: string | null;
      zip?: string | null;
    };
    phones?: Array<{ area?: string; number?: string }>;
    emails?: Array<{ address?: string }>;
    mainActivity?: { id?: number | string; text?: string };
    sideActivities?: Array<{ id?: number | string; text?: string }>;
  };

  const legalName = cleanText(data.company?.name);
  if (!legalName) {
    return null;
  }

  const firstPhone = data.phones?.[0];
  const phoneDigits = firstPhone
    ? digitsOnly(`${firstPhone.area ?? ""}${firstPhone.number ?? ""}`)
    : "";

  const cnaes: RawCnpjProfile["cnaes"] = [];
  if (data.mainActivity?.id) {
    cnaes.push({
      code: normalizeCnaeDigits(data.mainActivity.id),
      description: cleanText(data.mainActivity.text) || "Atividade principal",
      isPrimary: true,
    });
  }
  for (const side of data.sideActivities ?? []) {
    if (!side.id) continue;
    const code = normalizeCnaeDigits(side.id);
    if (cnaes.some((item) => item.code === code)) continue;
    cnaes.push({
      code,
      description: cleanText(side.text) || "Atividade secundária",
      isPrimary: false,
    });
  }

  return {
    source: "cnpja",
    cnpj,
    legalName,
    tradeName: cleanText(data.alias),
    statusText: cleanText(data.status?.text) || "Ativa",
    email: cleanText(data.emails?.[0]?.address).toLowerCase(),
    phone: phoneDigits,
    isSimples: Boolean(data.company?.simples?.optant),
    isMei: Boolean(data.company?.simei?.optant),
    ibgeCode: digitsOnly(String(data.address?.municipality ?? "")),
    street: cleanText(data.address?.street),
    number: cleanText(data.address?.number),
    complement: cleanText(data.address?.details),
    neighborhood: cleanText(data.address?.district),
    city: cleanText(data.address?.city),
    state: cleanText(data.address?.state).toUpperCase(),
    postalCode: digitsOnly(data.address?.zip ?? ""),
    cnaes,
  };
}

async function fetchFromBrasilApi(cnpj: string): Promise<RawCnpjProfile | null> {
  const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
    headers: { Accept: "application/json", "User-Agent": "Facila/1.0" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    razao_social?: string;
    nome_fantasia?: string | null;
    descricao_situacao_cadastral?: string;
    email?: string | null;
    ddd_telefone_1?: string | null;
    ddd_telefone_2?: string | null;
    opcao_pelo_simples?: boolean | null;
    opcao_pelo_mei?: boolean | null;
    codigo_municipio_ibge?: number | string | null;
    descricao_tipo_de_logradouro?: string | null;
    logradouro?: string | null;
    numero?: string | null;
    complemento?: string | null;
    bairro?: string | null;
    municipio?: string | null;
    uf?: string | null;
    cep?: string | null;
    cnae_fiscal?: number | string | null;
    cnae_fiscal_descricao?: string | null;
    cnaes_secundarios?: Array<{ codigo?: number | string; descricao?: string }>;
  };

  const legalName = cleanText(data.razao_social);
  if (!legalName) {
    return null;
  }

  const cnaes: RawCnpjProfile["cnaes"] = [];
  if (data.cnae_fiscal) {
    cnaes.push({
      code: normalizeCnaeDigits(data.cnae_fiscal),
      description: cleanText(data.cnae_fiscal_descricao) || "Atividade principal",
      isPrimary: true,
    });
  }
  for (const side of data.cnaes_secundarios ?? []) {
    if (!side.codigo) continue;
    const code = normalizeCnaeDigits(side.codigo);
    if (cnaes.some((item) => item.code === code)) continue;
    cnaes.push({
      code,
      description: cleanText(side.descricao) || "Atividade secundária",
      isPrimary: false,
    });
  }

  return {
    source: "brasilapi",
    cnpj,
    legalName,
    tradeName: cleanText(data.nome_fantasia),
    statusText: cleanText(data.descricao_situacao_cadastral) || "Ativa",
    email: cleanText(data.email).toLowerCase(),
    phone: digitsOnly(data.ddd_telefone_1 || data.ddd_telefone_2 || ""),
    isSimples: Boolean(data.opcao_pelo_simples),
    isMei: Boolean(data.opcao_pelo_mei),
    ibgeCode: digitsOnly(String(data.codigo_municipio_ibge ?? "")),
    street: formatStreetType(data.descricao_tipo_de_logradouro, data.logradouro),
    number: cleanText(data.numero),
    complement: cleanText(data.complemento),
    neighborhood: cleanText(data.bairro),
    city: cleanText(data.municipio),
    state: cleanText(data.uf).toUpperCase(),
    postalCode: digitsOnly(data.cep ?? ""),
    cnaes,
  };
}

const STOPWORDS = new Set([
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "para",
  "com",
  "sem",
  "ou",
  "por",
  "atividades",
  "atividade",
  "servicos",
  "serviços",
  "outros",
  "outras",
  "nao",
  "não",
  "especificados",
  "anteriormente",
]);

function extractSearchKeyword(description: string): string | null {
  const words = description
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !STOPWORDS.has(w.toLowerCase()));

  return words[0] ?? null;
}

export async function resolveEnrichedCnaeSuggestion(params: {
  code: string;
  description: string;
  opSimpNac?: "1" | "2" | "3";
}): Promise<CnaeTaxSuggestion> {
  const initial = buildCnaeTaxSuggestion({
    cnaeCode: params.code,
    cnaeDescription: params.description,
    opSimpNac: params.opSimpNac,
  });

  if (initial.nationalServiceCode) {
    const row = await getNationalServiceCodeByCode(initial.nationalServiceCode);
    return {
      ...initial,
      nationalServiceDescription: row?.description ?? initial.nationalServiceDescription,
    };
  }

  // Fallback por palavra-chave para CNAEs de serviço fora do catálogo curado
  if (initial.isService) {
    const keyword = extractSearchKeyword(params.description);
    if (keyword) {
      const matches = await searchNationalServiceCodes({ q: keyword, limit: 1 });
      const best = matches[0];
      if (best) {
        return buildCnaeTaxSuggestion({
          cnaeCode: params.code,
          cnaeDescription: params.description,
          opSimpNac: params.opSimpNac,
          fallbackNationalServiceCode: best.code,
          fallbackNationalServiceDescription: best.description,
        });
      }
    }
  }

  return initial;
}

export async function lookupPublicCnpj(
  rawCnpj: string,
  options?: { overrideOpSimpNac?: "1" | "2" | "3" },
): Promise<PublicCnpjLookupData | null> {
  const cnpj = digitsOnly(rawCnpj);
  if (!isValidCnpj(cnpj)) {
    throw new Error("invalid-cnpj");
  }

  let raw: RawCnpjProfile | null = null;
  try {
    raw = await fetchFromCnpja(cnpj);
  } catch {
    raw = null;
  }

  if (!raw) {
    try {
      raw = await fetchFromBrasilApi(cnpj);
    } catch {
      raw = null;
    }
  }

  if (!raw) {
    return null;
  }

  const opSimpNac: "1" | "2" | "3" =
    options?.overrideOpSimpNac ??
    (raw.isMei ? "2" : raw.isSimples ? "3" : "1");
  const regApTribSn: "1" | "" = opSimpNac === "3" ? "1" : "";

  const [municipality, enrichedCnaes] = await Promise.all([
    (async () => {
      if (raw.ibgeCode.length === 7) {
        const byIbge = await getMunicipalityByIbge(raw.ibgeCode);
        if (byIbge) return byIbge;
      }
      if (raw.city && raw.state) {
        return findMunicipalityByNameAndUf(raw.city, raw.state);
      }
      return null;
    })(),
    Promise.all(
      raw.cnaes
        .filter((item) => item.code.length === 7)
        .map(async (item): Promise<PublicCnpjCnae> => {
          const [cnaeRow, taxSuggestion] = await Promise.all([
            ensureCnaeCode({ code: item.code, description: item.description }).catch(() => ({
              code: item.code,
              description: item.description,
            })),
            resolveEnrichedCnaeSuggestion({
              code: item.code,
              description: item.description,
              opSimpNac,
            }),
          ]);

          return {
            code: cnaeRow.code,
            description: cnaeRow.description,
            isPrimary: item.isPrimary,
            taxSuggestion,
          };
        }),
    ),
  ]);

  const codMunicipioIbge = municipality?.ibgeCode ?? (raw.ibgeCode.length === 7 ? raw.ibgeCode : "");
  const city = municipality?.name ?? raw.city;
  const state = municipality?.uf ?? raw.state;
  const municipalityLabel = city && state ? `${city}/${state}` : "";

  return {
    source: raw.source,
    cnpj,
    legalName: raw.legalName,
    tradeName: raw.tradeName,
    statusText: raw.statusText,
    email: raw.email,
    phone: raw.phone,
    opSimpNac,
    regApTribSn,
    codMunicipioIbge,
    municipalityLabel,
    address: {
      street: raw.street,
      number: raw.number,
      complement: raw.complement,
      neighborhood: raw.neighborhood,
      city,
      state,
      postalCode: raw.postalCode,
      codMunicipioIbge,
    },
    cnaes: enrichedCnaes,
  };
}
