import {
  HttpStatusError,
  ReceitaRejectionError,
  UnreadableAuthorizedNfseError,
  defaultIsTransient,
  pendingEmissionId,
  type Layout,
  type PendingEmission,
} from "open-nfse";

export type EmissionFailureKind =
  | "authorized_unreadable"
  | "transient"
  | "permanent_rejection"
  | "local_pre_send";

/**
 * Classifica o erro da tentativa de emissão conforme tenha havido ou não
 * transmissão efetiva à Sefin Nacional.
 */
export function classifyEmissionFailure(
  error: unknown,
  hasSentToSefin: boolean,
): EmissionFailureKind {
  if (error instanceof UnreadableAuthorizedNfseError) {
    return "authorized_unreadable";
  }

  if (!hasSentToSefin) {
    return "local_pre_send";
  }

  if (error instanceof ReceitaRejectionError) {
    return "permanent_rejection";
  }

  if (defaultIsTransient(error)) {
    return "transient";
  }

  return "permanent_rejection";
}

/**
 * Detecta o quirk conhecido da Sefin Produção Restrita 1.6.0 onde `GET /dps/DPS{42}`
 * devolve HTTP 400 com código E2400 ("O ID da DPS deve conter 42 números") em vez de
 * aceitar o prefixo "DPS" de 45 caracteres.
 */
export function isE2400DpsIdLengthError(error: unknown): boolean {
  if (error instanceof HttpStatusError && error.status === 400) {
    const bodyText =
      typeof error.body === "string" ? error.body : JSON.stringify(error.body ?? "");
    const combined = `${error.message} ${bodyText}`;
    return /E2400|42\s*n[úu]meros|42\s*d[íi]gitos/i.test(combined);
  }

  if (error instanceof Error) {
    return /E2400/i.test(error.message);
  }

  return false;
}

/**
 * Remove o prefixo "DPS" de um infDPS.Id válido de 45 caracteres para fallback E2400.
 */
export function stripDpsPrefixForE2400(idDps: string): string | null {
  if (idDps.startsWith("DPS") && idDps.length === 45) {
    return idDps.slice(3);
  }

  return null;
}

export type BuildPersistFailedPayloadInput = {
  chaveAcesso: string;
  xmlNfse?: string;
  dpsXml?: string;
  idDps?: string;
  nDPS: number;
  issuerId: string;
  issuerServiceProfileId?: string | null;
  dpsSeries: string;
  environment: "homologacao" | "producao";
};

export function buildPersistFailedPayload(
  input: BuildPersistFailedPayloadInput,
): Record<string, unknown> {
  return {
    chaveAcesso: input.chaveAcesso,
    ...(input.xmlNfse ? { xmlNfse: input.xmlNfse } : {}),
    ...(input.dpsXml ? { dpsXml: input.dpsXml } : {}),
    ...(input.idDps ? { idDps: input.idDps } : {}),
    nDPS: input.nDPS,
    issuerId: input.issuerId,
    ...(input.issuerServiceProfileId
      ? { issuerServiceProfileId: input.issuerServiceProfileId }
      : {}),
    dpsSeries: input.dpsSeries,
    environment: input.environment,
  };
}

export function buildPendingEmissionEntry(params: {
  idDps: string;
  layout: Layout;
  emitenteCnpj: string;
  serie: string;
  nDPS: string;
  xmlAssinado: string;
  now?: Date;
  notBefore?: Date;
  error?: { message: string; errorName: string; transient: boolean };
}): PendingEmission {
  const now = params.now ?? new Date();

  return {
    id: pendingEmissionId(params.idDps),
    kind: "emission",
    layout: params.layout,
    idDps: params.idDps,
    emitenteCnpj: params.emitenteCnpj,
    serie: params.serie,
    nDPS: params.nDPS,
    xmlAssinado: params.xmlAssinado,
    firstAttemptAt: now,
    lastAttemptAt: now,
    attempts: 1,
    ...(params.notBefore ? { notBefore: params.notBefore } : {}),
    lastError: params.error ?? {
      message: "Transmissão iniciada — aguardando confirmação da Sefin Nacional.",
      errorName: "PendingTransmission",
      transient: true,
    },
  };
}
