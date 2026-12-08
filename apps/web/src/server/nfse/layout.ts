import "server-only";

export type NfseLayout = "nt004" | "nt009";

/**
 * Resolve o leiaute da DPS/NFS-e conforme ambiente:
 * - Homologação (Produção Restrita): sempre `nt009` (NT 009/2026 bundle 20261124+).
 * - Produção: controlado por `NFSE_PRODUCTION_LAYOUT` (`nt004` padrão até a virada de 07/12/2026;
 *   defina `NFSE_PRODUCTION_LAYOUT=nt009` para alternar sem novo deploy de código).
 */
export function resolveNfseLayout(environment: "homologacao" | "producao"): NfseLayout {
  if (environment === "homologacao") {
    return "nt009";
  }

  return process.env.NFSE_PRODUCTION_LAYOUT === "nt009" ? "nt009" : "nt004";
}
