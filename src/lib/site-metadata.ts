const FALLBACK_SITE_URL = "https://www.facila.com.br";

function isLocalUrl(value: string): boolean {
  try {
    const { hostname } = new URL(value);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  } catch {
    return true;
  }
}

/**
 * Resolve a URL canônica do site para `metadataBase`, `sitemap.xml` e `robots.txt`.
 * Evita vazar `http://localhost:*` do `.env` local em builds de produção.
 */
export function getSiteUrl(): URL {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.AUTH_URL && !isLocalUrl(process.env.AUTH_URL) ? process.env.AUTH_URL : undefined,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return new URL(candidate);
    } catch {
      // ignora valor inválido e tenta próximo
    }
  }

  return new URL(FALLBACK_SITE_URL);
}

export const SITE_NAME = "Facila";

export const DEFAULT_TITLE = "Facila — Faturamento em lote, contratos e NFS-e";
export const DEFAULT_DESCRIPTION =
  "Faturamento em lote, emissão automática de NFS-e no Padrão Nacional, gestão de contratos recorrentes e controle financeiro sem complicação.";

export const LANDING_TITLE = "Facila — Todas as notas do mês em um clique";
export const LANDING_DESCRIPTION =
  "Faturamento em lote para contratos recorrentes, emissão automática de NFS-e no Padrão Nacional e controle financeiro. Simples, sem treinamento e sem ERP complicado.";

export const OG_IMAGE_ALT =
  "Facila — Todas as notas do mês em um clique. Faturamento em lote, emissão automática de NFS-e e controle financeiro.";

export const SITE_KEYWORDS = [
  "faturamento em lote",
  "emissão de NFS-e",
  "NFS-e Padrão Nacional",
  "emissor de nota fiscal de serviço",
  "contratos recorrentes",
  "gestão financeira",
  "contas a receber",
  "emissão automática de nota fiscal",
  "Facila",
];
