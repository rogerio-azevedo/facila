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

export type PreparedSignedDps = {
  dps: DPS;
  idDps: string;
  xmlDpsAssinado: string;
};

/**
 * Monta, valida (CPF/CNPJ + XSD) e pré-assina a DPS em modo dry-run (sem enviar à Sefin).
 * Permite persistir `idDps` e o XML assinado (write-ahead) antes da transmissão HTTP.
 */
export async function prepareSignedDpsWithProfile(
  nfseClient: NfseClient,
  buildParams: BuildDpsParams,
  options: {
    tribFed?: TribFederal;
    unconditionalDiscount?: number;
  },
): Promise<PreparedSignedDps> {
  const { buildDps } = await import("open-nfse");

  const baseDps = buildDps(buildParams);
  const dps = attachExtraValores(baseDps, {
    tribFed: options.tribFed,
    unconditionalDiscount: options.unconditionalDiscount,
  });

  const dryRun = await nfseClient.emitirDpsPronta(
    dps as unknown as Parameters<typeof nfseClient.emitirDpsPronta>[0],
    {
      dryRun: true,
      skipCepValidation: true,
    },
  );

  return {
    dps,
    idDps: dps.infDPS.Id,
    xmlDpsAssinado: dryRun.xmlDpsAssinado,
  };
}

/**
 * Transmite à Sefin Nacional uma DPS já montada e validada por `prepareSignedDpsWithProfile`.
 */
export async function transmitPreparedDps(
  nfseClient: NfseClient,
  dps: DPS,
): Promise<NfseEmitResult> {
  return nfseClient.emitirDpsPronta(
    dps as unknown as Parameters<typeof nfseClient.emitirDpsPronta>[0],
    {
      skipValidation: true,
      skipCepValidation: true,
      skipCpfCnpjValidation: true,
    },
  );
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
  const prepared = await prepareSignedDpsWithProfile(nfseClient, buildParams, {
    tribFed: options.tribFed,
    unconditionalDiscount: options.unconditionalDiscount,
  });

  return transmitPreparedDps(nfseClient, prepared.dps);
}
