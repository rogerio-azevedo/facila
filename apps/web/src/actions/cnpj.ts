"use server";

import { digitsOnly, isValidCnpj } from "@/lib/validate-document";
import {
  lookupPublicCnpj,
  resolveEnrichedCnaeSuggestion,
  type PublicCnpjCnae,
  type PublicCnpjLookupData,
} from "@/server/cnpj/lookup-cnpj";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getIssuerById } from "@/server/dal/issuers";
import { can } from "@/server/policies";

export type { PublicCnpjCnae, PublicCnpjLookupData };

export type LookupCnpjActionResult =
  | { success: true; data: PublicCnpjLookupData }
  | { success: false; message: string };

export async function lookupCnpjAction(rawCnpj: string): Promise<LookupCnpjActionResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read") && !can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  const cnpj = digitsOnly(rawCnpj);
  if (!isValidCnpj(cnpj)) {
    return { success: false, message: "Informe um CNPJ válido com 14 dígitos." };
  }

  try {
    const data = await lookupPublicCnpj(cnpj);
    if (!data) {
      return {
        success: false,
        message: "CNPJ não encontrado na base pública da Receita Federal. Você pode preencher manualmente.",
      };
    }

    return { success: true, data };
  } catch {
    return {
      success: false,
      message: "Não foi possível consultar o CNPJ agora. Tente novamente ou preencha manualmente.",
    };
  }
}

export type IssuerCnpjTaxSuggestionsResult =
  | {
      success: true;
      legalName: string;
      statusText?: string;
      fromPublicRegistry: boolean;
      cnaes: PublicCnpjCnae[];
    }
  | { success: false; message: string };

/**
 * Busca os CNAEs do emissor na base pública do CNPJ (mesclando com os CNAEs já salvos)
 * e devolve o enquadramento fiscal calculado automaticamente para cada atividade.
 */
export async function resolveIssuerCnpjTaxSuggestionsAction(
  issuerId: string,
): Promise<IssuerCnpjTaxSuggestionsResult> {
  const issuer = await getIssuerById(issuerId);
  if (!issuer) {
    return { success: false, message: "Emissor não encontrado." };
  }

  const opSimpNac = issuer.opSimpNac as "1" | "2" | "3";
  let publicData: PublicCnpjLookupData | null = null;

  try {
    publicData = await lookupPublicCnpj(issuer.cnpj, { overrideOpSimpNac: opSimpNac });
  } catch {
    publicData = null;
  }

  const merged = new Map<string, PublicCnpjCnae>();

  for (const item of publicData?.cnaes ?? []) {
    merged.set(item.code, item);
  }

  const missingSavedCnaes = issuer.cnaes.filter((c) => !merged.has(c.cnaeCode));
  if (missingSavedCnaes.length > 0) {
    const resolvedSaved = await Promise.all(
      missingSavedCnaes.map(async (item): Promise<PublicCnpjCnae> => {
        const description = item.description ?? `CNAE ${item.cnaeCode}`;
        const taxSuggestion = await resolveEnrichedCnaeSuggestion({
          code: item.cnaeCode,
          description,
          opSimpNac,
        });
        return {
          code: item.cnaeCode,
          description,
          isPrimary: item.isPrimary,
          taxSuggestion,
        };
      }),
    );

    for (const item of resolvedSaved) {
      merged.set(item.code, item);
    }
  }

  const cnaes = Array.from(merged.values()).toSorted((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    if (a.taxSuggestion.isService !== b.taxSuggestion.isService) {
      return a.taxSuggestion.isService ? -1 : 1;
    }
    return a.code.localeCompare(b.code);
  });

  if (cnaes.length === 0) {
    return {
      success: false,
      message: "Nenhum CNAE encontrado para este CNPJ. Você pode adicionar uma tributação manualmente.",
    };
  }

  return {
    success: true,
    legalName: publicData?.legalName ?? issuer.legalName,
    statusText: publicData?.statusText,
    fromPublicRegistry: Boolean(publicData),
    cnaes,
  };
}
