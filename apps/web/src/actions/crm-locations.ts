"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { crmLocationSchema } from "@/schemas/crm-locations";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import {
  listCrmLocationsByAccountId,
  upsertPrimaryCrmLocationInternal,
} from "@/server/dal/crm-locations";
import { can } from "@/server/policies";

const uuidSchema = z.string().uuid();

/**
 * Salva o endereço de visita da ficha comercial.
 * Privacidade: quando solicita geocodificação na HERE API, envia SOMENTE os campos de endereço
 * (nunca envia nome da empresa, pessoa, telefone ou CPF/CNPJ).
 * Falha na geocodificação NUNCA impede salvar o endereço.
 */
export async function saveCrmLocationAction(
  input: unknown,
  options?: { autoGeocode?: boolean },
): Promise<
  | { success: true; latitude: number | null; longitude: number | null; geocodeStatus: string }
  | { success: false; error: string }
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmLocationSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Endereço inválido." };
  }

  const account = await getCrmAccountByIdInternal(ctx.companyId, parsed.data.accountId);
  if (!account) return { success: false, error: "Ficha comercial não encontrada." };
  if (!can(ctx, "crm:manage-team") && account.ownerUserId && account.ownerUserId !== ctx.userId) {
    return { success: false, error: "Sem permissão nesta ficha comercial." };
  }

  let latitude = parsed.data.latitude ?? null;
  let longitude = parsed.data.longitude ?? null;
  let geocodeStatus = parsed.data.geocodeStatus;

  if (latitude !== null && longitude !== null && geocodeStatus === "pending") {
    geocodeStatus = "manual";
  }

  // Geocodificação best-effort (apenas endereço puro, sem PII)
  if (
    options?.autoGeocode !== false &&
    (latitude === null || longitude === null) &&
    process.env.HERE_API_KEY &&
    (parsed.data.street || parsed.data.city)
  ) {
    try {
      const parts = [
        parsed.data.street,
        parsed.data.number,
        parsed.data.neighborhood,
        parsed.data.city,
        parsed.data.state,
        parsed.data.postalCode?.replace(/\D/g, ""),
      ].filter(Boolean);

      if (parts.length >= 2) {
        const url = new URL("https://discover.search.hereapi.com/v1/geocode");
        url.searchParams.set("q", parts.join(", "));
        url.searchParams.set("in", "countryCode:BRA");
        url.searchParams.set("limit", "1");
        url.searchParams.set("apiKey", process.env.HERE_API_KEY);

        const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(4000) });
        if (resp.ok) {
          const data = (await resp.json()) as {
            items?: Array<{
              position?: { lat: number; lng: number };
              resultType?: string;
            }>;
          };
          const first = data.items?.[0];
          if (first?.position) {
            latitude = first.position.lat;
            longitude = first.position.lng;
            geocodeStatus =
              first.resultType === "houseNumber" || first.resultType === "street"
                ? "resolved"
                : "approximate";
          } else {
            geocodeStatus = "failed";
          }
        }
      }
    } catch {
      geocodeStatus = "failed";
    }
  }

  const saved = await upsertPrimaryCrmLocationInternal(ctx.companyId, {
    ...parsed.data,
    latitude,
    longitude,
    geocodeStatus,
  });

  revalidatePath("/crm");
  revalidatePath("/maps");
  revalidatePath(`/crm/accounts/${parsed.data.accountId}`);

  return {
    success: true,
    latitude: saved.latitude,
    longitude: saved.longitude,
    geocodeStatus: saved.geocodeStatus,
  };
}

/**
 * Re-geocodifica o endereço de visita principal de uma ficha comercial (lead) sem coordenadas.
 * Envia somente os campos de endereço puro para a HERE API.
 */
export async function geocodeCrmAccountLocationAction(
  accountId: string,
): Promise<
  | { success: true; latitude: number; longitude: number; geocodeStatus: string }
  | { success: false; error: string }
> {
  const parsedId = uuidSchema.safeParse(accountId);
  if (!parsedId.success) {
    return { success: false, error: "Ficha comercial inválida." };
  }

  let ctx;
  try {
    ctx = await requireCompanyContext();
    if (!can(ctx, "crm:manage-own")) {
      throw new ForbiddenError();
    }
    await assertCrmEnabledForCompany(ctx.companyId);
  } catch (error) {
    if (error instanceof AuthError) {
      return { success: false, error: "Sua sessão expirou. Faça login novamente." };
    }
    if (error instanceof ForbiddenError) {
      return { success: false, error: "Você não tem permissão para atualizar esta localização." };
    }
    throw error;
  }

  const account = await getCrmAccountByIdInternal(ctx.companyId, parsedId.data);
  if (!account) {
    return { success: false, error: "Ficha comercial não encontrada." };
  }
  if (!can(ctx, "crm:manage-team") && account.ownerUserId && account.ownerUserId !== ctx.userId) {
    return { success: false, error: "Sem permissão nesta ficha comercial." };
  }

  const apiKey = process.env.HERE_API_KEY;
  if (!apiKey) {
    return { success: false, error: "Geocodificação automática não configurada (HERE_API_KEY)." };
  }

  const locations = await listCrmLocationsByAccountId(parsedId.data);
  const primary = locations.find((loc) => loc.isPrimary) ?? locations[0];
  if (!primary) {
    return { success: false, error: "Lead não possui endereço de visita cadastrado." };
  }

  const parts = [
    primary.street,
    primary.number,
    primary.neighborhood,
    primary.city,
    primary.state,
    primary.postalCode?.replace(/\D/g, ""),
  ].filter((part) => part && part.trim().length > 0);

  if (parts.length < 2) {
    return { success: false, error: "Endereço incompleto para geocodificação automática." };
  }

  const url = new URL("https://discover.search.hereapi.com/v1/geocode");
  url.searchParams.set("q", parts.join(", "));
  url.searchParams.set("in", "countryCode:BRA");
  url.searchParams.set("limit", "1");
  url.searchParams.set("apiKey", apiKey);

  try {
    const response = await fetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) {
      return { success: false, error: "Não foi possível localizar o endereço agora." };
    }

    const data = (await response.json()) as {
      items?: Array<{
        position?: { lat: number; lng: number };
        resultType?: string;
      }>;
    };
    const first = data.items?.[0];
    if (!first?.position) {
      return {
        success: false,
        error: "Endereço não encontrado automaticamente. Ajuste manualmente na ficha comercial.",
      };
    }

    const geocodeStatus =
      first.resultType === "houseNumber" || first.resultType === "street"
        ? "resolved"
        : "approximate";

    const saved = await upsertPrimaryCrmLocationInternal(ctx.companyId, {
      accountId: parsedId.data,
      label: primary.label,
      street: primary.street,
      number: primary.number,
      complement: primary.complement,
      neighborhood: primary.neighborhood,
      city: primary.city,
      state: primary.state,
      postalCode: primary.postalCode,
      codMunicipioIbge: primary.codMunicipioIbge,
      latitude: first.position.lat,
      longitude: first.position.lng,
      geocodeStatus,
      isPrimary: true,
    });

    revalidatePath("/crm");
    revalidatePath("/maps");
    revalidatePath(`/crm/accounts/${parsedId.data}`);

    return {
      success: true,
      latitude: saved.latitude!,
      longitude: saved.longitude!,
      geocodeStatus: saved.geocodeStatus,
    };
  } catch {
    return { success: false, error: "Erro ao consultar o serviço de geocodificação." };
  }
}
