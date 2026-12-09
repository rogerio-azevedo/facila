"use server";

import { revalidatePath } from "next/cache";

import { crmLocationSchema } from "@/schemas/crm-locations";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { upsertPrimaryCrmLocationInternal } from "@/server/dal/crm-locations";
import { can } from "@/server/policies";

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
  revalidatePath(`/crm/accounts/${parsed.data.accountId}`);

  return {
    success: true,
    latitude: saved.latitude,
    longitude: saved.longitude,
    geocodeStatus: saved.geocodeStatus,
  };
}
