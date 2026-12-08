import { slugify } from "@/lib/slugify";
import { digitsOnly } from "@/lib/validate-document";

export type CompanyDuplicateCandidate = {
  id: string;
  name: string;
  slug: string;
  document?: string | null;
};

const RANDOM_SLUG_SUFFIX_RE = /-[0-9a-f]{8}$/;

export function getBaseSlug(slug: string): string {
  const normalized = slug.trim().toLowerCase();
  return normalized.replace(RANDOM_SLUG_SUFFIX_RE, "");
}

export function normalizeCompanyNameKey(name: string): string {
  return slugify(name);
}

/**
 * Identifica empresas potencialmente duplicadas por:
 * 1. Mesmo nome normalizado (ex.: "Porter Vitória" vs "Porter Vitoria")
 * 2. Mesmo CNPJ (14 dígitos)
 * 3. Slug gerado automaticamente com sufixo aleatório de 8 hex que colide com outro slug base
 */
export function detectDuplicateCompanyIds(
  companies: readonly CompanyDuplicateCandidate[],
): Set<string> {
  const byNameKey = new Map<string, string[]>();
  const byDocument = new Map<string, string[]>();
  const byBaseSlug = new Map<string, string[]>();

  for (const company of companies) {
    const nameKey = normalizeCompanyNameKey(company.name);
    if (nameKey.length >= 2) {
      const list = byNameKey.get(nameKey);
      if (list) list.push(company.id);
      else byNameKey.set(nameKey, [company.id]);
    }

    const docDigits = digitsOnly(company.document ?? "");
    if (docDigits.length === 14) {
      const list = byDocument.get(docDigits);
      if (list) list.push(company.id);
      else byDocument.set(docDigits, [company.id]);
    }

    const baseSlug = getBaseSlug(company.slug);
    if (baseSlug.length >= 2) {
      const list = byBaseSlug.get(baseSlug);
      if (list) list.push(company.id);
      else byBaseSlug.set(baseSlug, [company.id]);
    }
  }

  const duplicates = new Set<string>();

  for (const ids of byNameKey.values()) {
    if (ids.length > 1) {
      for (const id of ids) duplicates.add(id);
    }
  }

  for (const ids of byDocument.values()) {
    if (ids.length > 1) {
      for (const id of ids) duplicates.add(id);
    }
  }

  for (const ids of byBaseSlug.values()) {
    if (ids.length > 1) {
      for (const id of ids) duplicates.add(id);
    }
  }

  return duplicates;
}

/**
 * Encontra empresas existentes semelhantes a um nome ou CNPJ digitado no formulário
 * para alertar o super admin antes de criar ou renomear uma empresa.
 */
export function findSimilarCompanies<T extends CompanyDuplicateCandidate>(
  companies: readonly T[],
  input: { name?: string; document?: string | null; excludeId?: string },
): T[] {
  const targetNameKey = input.name ? normalizeCompanyNameKey(input.name) : "";
  const targetDoc = digitsOnly(input.document ?? "");

  if (targetNameKey.length < 2 && targetDoc.length !== 14) {
    return [];
  }

  return companies.filter((company) => {
    if (input.excludeId && company.id === input.excludeId) {
      return false;
    }

    if (targetNameKey.length >= 2) {
      const existingNameKey = normalizeCompanyNameKey(company.name);
      const existingBaseSlug = getBaseSlug(company.slug);
      if (existingNameKey === targetNameKey || existingBaseSlug === targetNameKey) {
        return true;
      }
    }

    if (targetDoc.length === 14) {
      const existingDoc = digitsOnly(company.document ?? "");
      if (existingDoc === targetDoc) {
        return true;
      }
    }

    return false;
  });
}
