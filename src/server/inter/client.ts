import "server-only";

import type { IncomingHttpHeaders } from "node:http";
import https from "node:https";
import nodeTls from "node:tls";
import { URL } from "node:url";

import {
  formatLinhaDigitavel,
  isPdfBuffer,
  normalizeInterPdfBuffer,
  parseInterAmount,
  resolveInterPaymentMethod,
} from "@/lib/inter-helpers";
import { decryptSecret } from "@/server/security/certificate-crypto";
import {
  getInterRuntimeConfig,
  saveInterCachedOAuthToken,
  type InterRuntimeConfig,
} from "./credentials";

type InterTokenResponse = {
  access_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
};

export type InterPagadorInput = {
  cpfCnpj: string;
  tipoPessoa: "FISICA" | "JURIDICA";
  nome: string;
  endereco: string;
  numero: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  uf: string;
  cep: string;
};

export type InterCreateChargeInput = {
  seuNumero: string;
  valorNominal: number;
  dataVencimento: string;
  numDiasAgenda?: number;
  pagador: InterPagadorInput;
  mensagem?: {
    linha1?: string;
    linha2?: string;
    linha3?: string;
    linha4?: string;
    linha5?: string;
  };
  multa?: {
    codigo: "PERCENTUAL" | "VALORFIXO" | "NAOTEMMULTA";
    taxa?: number;
    valor?: number;
  };
  mora?: {
    codigo: "VALORDIA" | "TAXAMENSAL" | "ISENTO";
    taxa?: number;
    valor?: number;
  };
  formasRecebimento?: Array<"BOLETO" | "PIX" | "SEM_FORMA_PAGAMENTO">;
};

export type InterChargeSituation =
  | "RECEBIDO"
  | "MARCADO_RECEBIDO"
  | "A_RECEBER"
  | "ATRASADO"
  | "CANCELADO"
  | "EXPIRADO"
  | "FALHA_EMISSAO"
  | "EM_PROCESSAMENTO"
  | "PROTESTO";

export type InterChargeListItem = {
  codigoSolicitacao: string;
  seuNumero?: string;
  situacao?: string;
  valorNominal?: number;
  valorTotalRecebido?: number;
  dataSituacao?: string;
  nossoNumero?: string;
  origemRecebimento?: string;
  paymentMethod?: "pix" | "boleto";
};

export type InterChargeDetails = {
  codigoSolicitacao: string;
  nossoNumero?: string;
  linhaDigitavel?: string;
  codigoBarras?: string;
  linhaDigitavelFormatted?: string;
  pixCopyPaste?: string;
  pixTxid?: string;
  situacao?: string;
  valorNominal?: number;
  valorTotalRecebido?: number;
  dataSituacao?: string;
  dataVencimento?: string;
  seuNumero?: string;
  origemRecebimento?: string;
  paymentMethod?: "pix" | "boleto";
};

export type InterBalanceResponse = {
  disponivel: number;
  bloqueadoCheque?: number;
  bloqueadoJudicialmente?: number;
  bloqueadoAdministrativo?: number;
  limite?: number;
};

export type InterStatementTransaction = {
  idTransacao?: string;
  dataEntrada?: string;
  tipoTransacao?: string;
  tipoOperacao?: string;
  valor?: string | number;
  titulo?: string;
  descricao?: string;
  detalhes?: Record<string, unknown>;
};

type InterChargeCollectionResponse = {
  cobrancas?: Array<Record<string, unknown>>;
  totalPaginas?: number;
  totalElementos?: number;
  tamanhoPagina?: number;
  primeiraPagina?: boolean;
  ultimaPagina?: boolean;
  paginacao?: {
    paginaAtual?: number;
    itensPorPagina?: number;
    quantidadeDePaginas?: number;
    quantidadeTotalDeItens?: number;
    ultimaPagina?: boolean;
  };
};

class InterHttpError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly headers: IncomingHttpHeaders,
  ) {
    super(message);
  }
}

const memoryTokenCache = new Map<string, { value: string; expiresAt: number }>();

function asText(v: unknown): string {
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}

function createMtlsAgent(config: InterRuntimeConfig): https.Agent {
  return new https.Agent({
    cert: config.cert,
    key: config.key,
    ca: [...nodeTls.rootCertificates],
    rejectUnauthorized: true,
  });
}

function parseRetryAfterMs(headers: IncomingHttpHeaders): number {
  const retryAfter = headers["retry-after"];
  if (!retryAfter) return 5_000;
  const asNumber = Number(retryAfter);
  if (Number.isFinite(asNumber) && asNumber >= 0) {
    return Math.max(asNumber * 1000, 1000);
  }
  const asDate = Date.parse(String(retryAfter));
  if (!Number.isNaN(asDate)) {
    return Math.max(asDate - Date.now(), 1000);
  }
  return 5_000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function executeHttpsRequest<T>(params: {
  url: URL;
  agent: https.Agent;
  method: "GET" | "POST" | "PUT" | "DELETE";
  headers: Record<string, string>;
  body?: string;
  responseType?: "json" | "buffer";
}): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      params.url,
      {
        method: params.method,
        agent: params.agent,
        headers: params.headers,
        timeout: 20_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on("end", () => {
          const raw = Buffer.concat(chunks);
          if (res.statusCode && res.statusCode >= 400) {
            reject(
              new InterHttpError(
                `Inter API ${params.method} ${params.url.pathname} falhou (${res.statusCode}): ${raw.toString("utf8").slice(0, 500)}`,
                res.statusCode,
                res.headers,
              ),
            );
            return;
          }
          if (params.responseType === "buffer") {
            resolve(raw as T);
            return;
          }
          if (raw.length === 0) {
            resolve({} as T);
            return;
          }
          try {
            resolve(JSON.parse(raw.toString("utf8")) as T);
          } catch {
            reject(
              new Error(
                `Resposta inválida da Inter API em ${params.url.pathname}: ${raw.toString("utf8").slice(0, 200)}`,
              ),
            );
          }
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error(`Timeout na Inter API em ${params.url.pathname}`));
    });
    req.on("error", reject);
    if (params.body) req.write(params.body);
    req.end();
  });
}

async function requestWithBackoff<T>(params: {
  config: InterRuntimeConfig;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  responseType?: "json" | "buffer";
}): Promise<T> {
  const url = new URL(params.path, `${params.config.baseUrl}/`);
  const agent = createMtlsAgent(params.config);
  const headers: Record<string, string> = { ...(params.headers ?? {}) };

  let body: string | undefined;
  if (params.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(params.body);
  }

  let retried429 = false;
  while (true) {
    try {
      return await executeHttpsRequest<T>({
        url,
        agent,
        method: params.method,
        headers,
        body,
        responseType: params.responseType,
      });
    } catch (error) {
      if (error instanceof InterHttpError && error.statusCode === 429 && !retried429) {
        retried429 = true;
        const retryAfterMs = parseRetryAfterMs(error.headers);
        await sleep(Math.min(retryAfterMs, 15_000));
        continue;
      }
      throw error;
    }
  }
}

async function getAccessToken(
  config: InterRuntimeConfig,
  scopeOverride?: string,
): Promise<string> {
  const effectiveScope = scopeOverride ?? config.oauthScope;
  const cacheKey = `${config.bankAccountId}|${effectiveScope}`;
  const now = Date.now();

  const memCached = memoryTokenCache.get(cacheKey);
  if (memCached && memCached.expiresAt > now + 45_000) {
    return memCached.value;
  }

  if (
    !scopeOverride &&
    config.dbAccessTokenCiphertext &&
    config.dbAccessTokenExpiresAt &&
    config.dbAccessTokenExpiresAt.getTime() > now + 60_000
  ) {
    try {
      const decrypted = decryptSecret(config.dbAccessTokenCiphertext);
      memoryTokenCache.set(cacheKey, {
        value: decrypted,
        expiresAt: config.dbAccessTokenExpiresAt.getTime(),
      });
      return decrypted;
    } catch {
      // Cache corrompido ou chave rotacionada — renova token
    }
  }

  const agent = createMtlsAgent(config);
  const url = new URL("oauth/v2/token", `${config.baseUrl}/`);
  const formBody = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    grant_type: "client_credentials",
    scope: effectiveScope,
  }).toString();

  const token = await executeHttpsRequest<InterTokenResponse>({
    url,
    agent,
    method: "POST",
    body: formBody,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "Content-Length": String(Buffer.byteLength(formBody)),
    },
  });

  const expiresAtMs = now + (token.expires_in || 3600) * 1000;
  memoryTokenCache.set(cacheKey, { value: token.access_token, expiresAt: expiresAtMs });

  if (!scopeOverride) {
    await saveInterCachedOAuthToken({
      bankAccountId: config.bankAccountId,
      accessToken: token.access_token,
      expiresAt: new Date(expiresAtMs),
    }).catch(() => {});
  }

  return token.access_token;
}

async function authorizedRequest<T>(params: {
  bankAccountId: string;
  companyId?: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  body?: unknown;
  scopeOverride?: string;
  responseType?: "json" | "buffer";
}): Promise<T> {
  const config = await getInterRuntimeConfig(params.bankAccountId, params.companyId);
  const token = await getAccessToken(config, params.scopeOverride);

  return requestWithBackoff<T>({
    config,
    method: params.method,
    path: params.path,
    body: params.body,
    responseType: params.responseType,
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Conta-Corrente": config.contaCorrente,
    },
  });
}

export async function testInterOAuthConnection(
  bankAccountId: string,
  companyId?: string,
): Promise<{ ok: true }> {
  const config = await getInterRuntimeConfig(bankAccountId, companyId);
  memoryTokenCache.delete(`${config.bankAccountId}|${config.oauthScope}`);
  await getAccessToken(
    { ...config, dbAccessTokenCiphertext: null, dbAccessTokenExpiresAt: null },
    undefined,
  );
  return { ok: true };
}

export async function createInterCharge(
  bankAccountId: string,
  input: InterCreateChargeInput,
  companyId?: string,
): Promise<{ codigoSolicitacao: string }> {
  return authorizedRequest<{ codigoSolicitacao: string }>({
    bankAccountId,
    companyId,
    method: "POST",
    path: "cobranca/v3/cobrancas",
    body: input,
  });
}

export async function getInterCharge(
  bankAccountId: string,
  codigoSolicitacao: string,
  companyId?: string,
): Promise<Record<string, unknown>> {
  return authorizedRequest<Record<string, unknown>>({
    bankAccountId,
    companyId,
    method: "GET",
    path: `cobranca/v3/cobrancas/${encodeURIComponent(codigoSolicitacao)}`,
  });
}

export async function getInterChargePdf(
  bankAccountId: string,
  codigoSolicitacao: string,
  companyId?: string,
): Promise<Buffer> {
  const raw = await authorizedRequest<Buffer>({
    bankAccountId,
    companyId,
    method: "GET",
    path: `cobranca/v3/cobrancas/${encodeURIComponent(codigoSolicitacao)}/pdf`,
    responseType: "buffer",
  });
  const pdf = normalizeInterPdfBuffer(raw);
  if (!isPdfBuffer(pdf)) {
    throw new Error(
      "Resposta inválida ao obter PDF do boleto Inter (conteúdo não é PDF).",
    );
  }
  return pdf;
}

export async function cancelInterCharge(
  bankAccountId: string,
  codigoSolicitacao: string,
  motivoCancelamento: string,
  companyId?: string,
): Promise<void> {
  await authorizedRequest({
    bankAccountId,
    companyId,
    method: "POST",
    path: `cobranca/v3/cobrancas/${encodeURIComponent(codigoSolicitacao)}/cancelar`,
    body: { motivoCancelamento },
  });
}

export function parseInterChargeDetails(
  payload: Record<string, unknown>,
): InterChargeDetails {
  const cobranca = (payload.cobranca ?? payload) as Record<string, unknown>;
  const boleto = (payload.boleto ?? {}) as Record<string, unknown>;
  const pix = (payload.pix ?? {}) as Record<string, unknown>;

  const codigoSolicitacao = asText(cobranca.codigoSolicitacao ?? payload.codigoSolicitacao);
  const linhaDigitavel = asText(boleto.linhaDigitavel ?? cobranca.linhaDigitavel);
  const pixCopyPasteRaw =
    pix.pixCopiaECola ?? cobranca.pixCopiaECola ?? payload.pixCopiaECola;
  const pixTxidRaw = pix.txid ?? cobranca.txid ?? payload.txid;
  const origemRecebimento = asText(
    cobranca.origemRecebimento ?? payload.origemRecebimento,
  ).trim();
  const dataSituacao = asText(
    cobranca.dataSituacao ??
      cobranca.dataPagamento ??
      cobranca.dataHoraSituacao ??
      payload.dataSituacao ??
      payload.dataPagamento ??
      payload.dataHoraSituacao,
  ).trim();

  return {
    codigoSolicitacao,
    nossoNumero: asText(boleto.nossoNumero ?? cobranca.nossoNumero),
    linhaDigitavel,
    linhaDigitavelFormatted: formatLinhaDigitavel(linhaDigitavel),
    codigoBarras: asText(boleto.codigoBarras ?? cobranca.codigoBarras),
    pixCopyPaste:
      typeof pixCopyPasteRaw === "string" && pixCopyPasteRaw.trim()
        ? pixCopyPasteRaw.trim()
        : undefined,
    pixTxid:
      typeof pixTxidRaw === "string" && pixTxidRaw.trim() ? pixTxidRaw.trim() : undefined,
    situacao: asText(cobranca.situacao ?? payload.situacao),
    valorNominal: parseInterAmount(cobranca.valorNominal ?? payload.valorNominal) ?? 0,
    valorTotalRecebido: parseInterAmount(
      cobranca.valorTotalRecebido ?? payload.valorTotalRecebido,
    ),
    dataSituacao: dataSituacao || undefined,
    dataVencimento: asText(cobranca.dataVencimento),
    seuNumero: asText(cobranca.seuNumero ?? payload.seuNumero),
    origemRecebimento: origemRecebimento || undefined,
    paymentMethod: origemRecebimento
      ? resolveInterPaymentMethod(origemRecebimento)
      : undefined,
  };
}

export async function waitForInterChargeDetails(
  bankAccountId: string,
  codigoSolicitacao: string,
  companyId?: string,
  attempts = 6,
  delayMs = 1800,
): Promise<InterChargeDetails> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const payload = await getInterCharge(bankAccountId, codigoSolicitacao, companyId);
      const details = parseInterChargeDetails(payload);
      if (details.linhaDigitavel || details.nossoNumero || details.pixCopyPaste) {
        return details;
      }
      lastError = new Error("Cobrança Inter ainda em processamento.");
    } catch (error) {
      lastError =
        error instanceof Error ? error : new Error("Erro ao consultar cobrança Inter.");
    }

    if (attempt < attempts - 1) {
      await sleep(delayMs);
    }
  }

  throw lastError ?? new Error("Não foi possível obter dados do boleto Inter.");
}

function parseChargeListItem(raw: Record<string, unknown>): InterChargeListItem {
  const cobranca = (raw.cobranca ?? raw) as Record<string, unknown>;
  const boleto = (raw.boleto ?? {}) as Record<string, unknown>;
  const origemRecebimento = asText(
    cobranca.origemRecebimento ?? raw.origemRecebimento,
  ).trim();

  return {
    codigoSolicitacao: asText(cobranca.codigoSolicitacao ?? raw.codigoSolicitacao),
    seuNumero: asText(cobranca.seuNumero ?? raw.seuNumero),
    situacao: asText(cobranca.situacao ?? raw.situacao),
    valorNominal: parseInterAmount(cobranca.valorNominal ?? raw.valorNominal) ?? 0,
    valorTotalRecebido:
      parseInterAmount(
        cobranca.valorTotalRecebido ??
          raw.valorTotalRecebido ??
          cobranca.valorNominal ??
          raw.valorNominal,
      ) ?? 0,
    dataSituacao: asText(
      cobranca.dataSituacao ??
        cobranca.dataPagamento ??
        cobranca.dataHoraSituacao ??
        raw.dataSituacao ??
        raw.dataPagamento ??
        raw.dataHoraSituacao,
    ),
    nossoNumero: asText(boleto.nossoNumero ?? cobranca.nossoNumero ?? raw.nossoNumero),
    origemRecebimento: origemRecebimento || undefined,
    paymentMethod: origemRecebimento
      ? resolveInterPaymentMethod(origemRecebimento)
      : undefined,
  };
}

export async function listInterCharges(
  bankAccountId: string,
  params: {
    dataInicial: string;
    dataFinal: string;
    filtrarDataPor?: "VENCIMENTO" | "EMISSAO" | "PAGAMENTO";
    situacao?: InterChargeSituation;
    itensPorPagina?: number;
    paginaAtual?: number;
  },
  companyId?: string,
): Promise<InterChargeListItem[]> {
  const allItems: InterChargeListItem[] = [];
  let paginaAtual = params.paginaAtual ?? 0;
  let ultimaPagina = false;

  do {
    const query = new URLSearchParams({
      dataInicial: params.dataInicial,
      dataFinal: params.dataFinal,
    });
    if (params.filtrarDataPor) query.set("filtrarDataPor", params.filtrarDataPor);
    if (params.situacao) query.set("situacao", params.situacao);
    query.set("paginacao.itensPorPagina", String(params.itensPorPagina ?? 100));
    query.set("paginacao.paginaAtual", String(paginaAtual));

    const response = await authorizedRequest<InterChargeCollectionResponse>({
      bankAccountId,
      companyId,
      method: "GET",
      path: `cobranca/v3/cobrancas?${query.toString()}`,
    });

    const pageItems = (response.cobrancas ?? []).map(parseChargeListItem);
    allItems.push(...pageItems);

    const totalPages =
      response.totalPaginas ?? response.paginacao?.quantidadeDePaginas ?? 1;
    const isLastFlag =
      response.ultimaPagina === true || response.paginacao?.ultimaPagina === true;
    ultimaPagina = isLastFlag || pageItems.length === 0 || paginaAtual + 1 >= totalPages;
    paginaAtual += 1;
  } while (!ultimaPagina);

  return allItems;
}

export async function registerInterCobrancaWebhook(
  bankAccountId: string,
  webhookUrl: string,
  companyId?: string,
): Promise<void> {
  await authorizedRequest({
    bankAccountId,
    companyId,
    method: "PUT",
    path: "cobranca/v3/cobrancas/webhook",
    body: { webhookUrl },
  });
}

export async function getInterCobrancaWebhook(
  bankAccountId: string,
  companyId?: string,
): Promise<{ webhookUrl?: string }> {
  return authorizedRequest<{ webhookUrl?: string }>({
    bankAccountId,
    companyId,
    method: "GET",
    path: "cobranca/v3/cobrancas/webhook",
  });
}

export async function deleteInterCobrancaWebhook(
  bankAccountId: string,
  companyId?: string,
): Promise<void> {
  await authorizedRequest({
    bankAccountId,
    companyId,
    method: "DELETE",
    path: "cobranca/v3/cobrancas/webhook",
  });
}

export async function getInterBalance(
  bankAccountId: string,
  companyId?: string,
): Promise<InterBalanceResponse> {
  return authorizedRequest<InterBalanceResponse>({
    bankAccountId,
    companyId,
    method: "GET",
    path: "banking/v2/saldo",
    scopeOverride: "extrato.read",
  });
}

export async function getInterStatement(
  bankAccountId: string,
  dataInicio: string,
  dataFim: string,
  companyId?: string,
): Promise<InterStatementTransaction[]> {
  const query = new URLSearchParams({ dataInicio, dataFim });
  const response = await authorizedRequest<{
    transacoes?: InterStatementTransaction[];
  }>({
    bankAccountId,
    companyId,
    method: "GET",
    path: `banking/v2/extrato?${query.toString()}`,
    scopeOverride: "extrato.read",
  });
  return response.transacoes ?? [];
}
