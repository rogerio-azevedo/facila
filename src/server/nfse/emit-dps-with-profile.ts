import "server-only";

import type {
  BuildDpsParams,
  DPS,
  NfseClient,
  NfseEmitResult,
  TribFederal,
} from "open-nfse";
import type { IssuerServiceProfileRecord } from "@/server/dal/issuer-service-profiles";

function attachExtraValores(
  dps: DPS,
  options: {
    tribFed?: TribFederal;
    unconditionalDiscount?: number;
  },
): DPS {
  const hasTribFed = Boolean(options.tribFed);
  const hasDiscount =
    options.unconditionalDiscount !== undefined && options.unconditionalDiscount > 0;

  if (!hasTribFed && !hasDiscount) {
    return dps;
  }

  const nextValores = {
    ...dps.infDPS.valores,
    ...(hasDiscount
      ? {
          vDescCondIncond: {
            ...dps.infDPS.valores.vDescCondIncond,
            vDescIncond: options.unconditionalDiscount,
          },
        }
      : {}),
    trib: {
      ...dps.infDPS.valores.trib,
      ...(hasTribFed ? { tribFed: options.tribFed } : {}),
    },
  };

  return {
    ...dps,
    infDPS: {
      ...dps.infDPS,
      valores: nextValores,
    },
  } as DPS;
}

export async function emitDpsWithProfile(
  nfseClient: NfseClient,
  buildParams: BuildDpsParams,
  _profile: IssuerServiceProfileRecord,
  options: {
    issuerId: string;
    environment: "homologacao" | "producao";
    tribFed?: TribFederal;
    unconditionalDiscount?: number;
  },
): Promise<NfseEmitResult> {
  const { buildDps } = await import("open-nfse");

  const baseDps = buildDps(buildParams);
  const dps = attachExtraValores(baseDps, {
    tribFed: options.tribFed,
    unconditionalDiscount: options.unconditionalDiscount,
  });

  return nfseClient.emitirDpsPronta(
    dps as unknown as Parameters<typeof nfseClient.emitirDpsPronta>[0],
    {
      skipCepValidation: true,
    },
  );
}
