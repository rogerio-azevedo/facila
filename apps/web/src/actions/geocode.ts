"use server";

import {
  geocodeAddressInputSchema,
  geocodeQueryInputSchema,
  type AddressFormState,
  type GeocodeCandidate,
} from "@/schemas/addresses";
import { can } from "@/server/policies";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";

type HereDiscoverItem = {
  title?: string;
  address?: {
    label?: string;
    district?: string;
    city?: string;
    stateCode?: string;
  };
  position?: { lat: number; lng: number };
};

type HereDiscoverResponse = {
  items?: HereDiscoverItem[];
};

export async function geocodeAddressAction(input: unknown): Promise<AddressFormState> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "clients:read")) {
      throw new ForbiddenError();
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "Sua sessão expirou. Faça login novamente." };
    }
    if (error instanceof ForbiddenError) {
      return { error: "Você não tem permissão para consultar endereços no mapa." };
    }
    throw error;
  }

  const parsed = geocodeAddressInputSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Preencha rua, número, bairro, cidade e UF antes de buscar no mapa" };
  }

  const apiKey = process.env.HERE_API_KEY;
  if (!apiKey) {
    return { error: "Geocoding não configurado (HERE_API_KEY ausente)" };
  }

  const { street, number, neighborhood, city, state, postalCode } = parsed.data;
  const parts = [street, number, neighborhood, city, state, postalCode?.replace(/\D/g, "")].filter(
    Boolean,
  );
  const query = parts.join(", ");

  const url = new URL("https://discover.search.hereapi.com/v1/geocode");
  url.searchParams.set("q", query);
  url.searchParams.set("in", "countryCode:BRA");
  url.searchParams.set("limit", "1");
  url.searchParams.set("apiKey", apiKey);

  try {
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) {
      return { error: "Não foi possível localizar o endereço no mapa" };
    }

    const data = (await response.json()) as HereDiscoverResponse;
    const pos = data.items?.[0]?.position;
    if (!pos) {
      return { error: "Endereço não encontrado. Ajuste os campos ou clique no mapa." };
    }

    return { lat: pos.lat, lng: pos.lng };
  } catch {
    return { error: "Não foi possível consultar o mapa agora. Tente novamente ou clique no mapa." };
  }
}

export type GeocodeMapQueryResult =
  | { success: true; candidates: GeocodeCandidate[] }
  | { success: false; error: string };

/**
 * Geocodifica uma busca livre de endereço ou CEP no Brasil para simular a localização
 * de um lead/endereço no mapa `/maps` (ex.: em apresentações comerciais).
 * Envia apenas o texto de endereço informado, sem dados pessoais.
 */
export async function geocodeMapQueryAction(input: unknown): Promise<GeocodeMapQueryResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "clients:read")) {
      throw new ForbiddenError();
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return { success: false, error: "Sua sessão expirou. Faça login novamente." };
    }
    if (error instanceof ForbiddenError) {
      return { success: false, error: "Você não tem permissão para consultar endereços no mapa." };
    }
    throw error;
  }

  const parsed = geocodeQueryInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Informe um endereço ou CEP válido.",
    };
  }

  const apiKey = process.env.HERE_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error:
        "Busca automática por endereço não configurada (HERE_API_KEY ausente). Use 'Marcar no mapa' para clicar no local desejado.",
    };
  }

  const url = new URL("https://discover.search.hereapi.com/v1/geocode");
  url.searchParams.set("q", parsed.data.query);
  url.searchParams.set("in", "countryCode:BRA");
  url.searchParams.set("limit", "5");
  url.searchParams.set("apiKey", apiKey);

  try {
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) {
      return { success: false, error: "Não foi possível localizar esse endereço agora." };
    }

    const data = (await response.json()) as HereDiscoverResponse;
    const candidates: GeocodeCandidate[] = [];
    for (const item of data.items ?? []) {
      if (!item.position) continue;
      candidates.push({
        label: item.address?.label || item.title || parsed.data.query,
        latitude: item.position.lat,
        longitude: item.position.lng,
        neighborhood: item.address?.district ?? null,
        city: item.address?.city ?? null,
        state: item.address?.stateCode ?? null,
      });
    }

    if (candidates.length === 0) {
      return {
        success: false,
        error: "Endereço não encontrado. Tente incluir cidade/UF ou clique diretamente no mapa.",
      };
    }

    return { success: true, candidates };
  } catch {
    return {
      success: false,
      error: "Erro de comunicação ao buscar o endereço. Tente novamente ou clique no mapa.",
    };
  }
}
