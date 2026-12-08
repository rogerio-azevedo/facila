export const INTER_BANK_CODE = "077";
export const INTER_MIN_CHARGE_AMOUNT = 2.5;
export const INTER_SAME_DAY_CUTOFF_HOUR = 19;
export const INTER_SAME_DAY_CUTOFF_MINUTE = 59;
export const INTER_BRAZIL_TZ = "America/Sao_Paulo";

export const INTER_PAID_STATUSES = new Set([
  "RECEBIDO",
  "MARCADO_RECEBIDO",
  "PAGO",
  "LIQUIDADO",
]);

export function normalizeBankCode(bankCode?: string | null): string {
  const digits = (bankCode ?? "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.padStart(3, "0").slice(-3);
}

export function isInterBankCode(bankCode?: string | null): boolean {
  return normalizeBankCode(bankCode) === INTER_BANK_CODE;
}

export function buildInterContaCorrente(params: {
  accountNumber?: string | null;
  accountDigit?: string | null;
}): string {
  const digits = `${params.accountNumber ?? ""}${params.accountDigit ?? ""}`.replace(/\D/g, "");
  return digits.replace(/^0+/, "") || digits;
}

export function isPdfBuffer(buffer: Uint8Array): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  );
}

/** O Banco Inter pode retornar PDF binário ou JSON `{ "pdf": "<base64>" }`. */
export function normalizeInterPdfBuffer(raw: Buffer): Buffer {
  if (isPdfBuffer(raw)) return raw;
  const text = raw.toString("utf8").trim();
  if (!text.startsWith("{")) return raw;
  try {
    const parsed = JSON.parse(text) as { pdf?: string };
    if (typeof parsed.pdf === "string" && parsed.pdf.length > 0) {
      return Buffer.from(parsed.pdf, "base64");
    }
  } catch {
    return raw;
  }
  return raw;
}

export function formatLinhaDigitavel(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 47) return value;
  return `${digits.slice(0, 5)}.${digits.slice(5, 10)} ${digits.slice(10, 15)}.${digits.slice(15, 21)} ${digits.slice(21, 26)}.${digits.slice(26, 32)} ${digits.slice(32, 33)} ${digits.slice(33)}`;
}

/**
 * Calcula o valor líquido a cobrar no boleto Inter abatendo desconto incondicionado
 * e retenções fiscais da NFS-e (ISS/IRRF/CSRF/INSS).
 */
export function computeReceivableNetBoletoAmount(params: {
  amount: string | number;
  unconditionalDiscount?: string | number | null;
  withheldTotal?: string | number | null;
}): number {
  const gross = Number(params.amount) || 0;
  const discount = Number(params.unconditionalDiscount ?? 0) || 0;
  const withheld = Number(params.withheldTotal ?? 0) || 0;
  const net = Math.max(0, gross - discount - withheld);
  return Math.round((net + Number.EPSILON) * 100) / 100;
}

export function getTodayYmdBrazil(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: INTER_BRAZIL_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function getBrazilHourMinute(now = new Date()): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: INTER_BRAZIL_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  return {
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
  };
}

export function validateInterChargeConstraints(params: {
  amount: number;
  dueDateYmd: string;
  todayBrazilYmd?: string;
  brazilHour?: number;
  brazilMinute?: number;
}): string | null {
  if (!Number.isFinite(params.amount) || params.amount < INTER_MIN_CHARGE_AMOUNT) {
    return `Valor líquido mínimo para boleto Inter é R$ ${INTER_MIN_CHARGE_AMOUNT.toFixed(2).replace(".", ",")}.`;
  }

  const todayYmd = params.todayBrazilYmd ?? getTodayYmdBrazil();
  if (params.dueDateYmd < todayYmd) {
    return "O vencimento não pode ser anterior à data atual para emissão de boleto Inter.";
  }

  if (params.dueDateYmd === todayYmd) {
    const hm =
      params.brazilHour !== undefined && params.brazilMinute !== undefined
        ? { hour: params.brazilHour, minute: params.brazilMinute }
        : getBrazilHourMinute();

    if (
      hm.hour > INTER_SAME_DAY_CUTOFF_HOUR ||
      (hm.hour === INTER_SAME_DAY_CUTOFF_HOUR && hm.minute >= INTER_SAME_DAY_CUTOFF_MINUTE)
    ) {
      return "Cobranças Inter com vencimento no mesmo dia só podem ser emitidas até 19h59 (Brasília).";
    }
  }

  return null;
}

export function normalizePaymentDateYmd(value?: string | null, now = new Date()): string {
  if (value?.trim()) {
    const direct = value.trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(direct)) return direct;
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return getTodayYmdBrazil(now);
}

export function parseInterAmount(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  const lastComma = trimmed.lastIndexOf(",");
  const lastDot = trimmed.lastIndexOf(".");
  let normalized = trimmed;
  if (lastComma !== -1 && lastDot !== -1) {
    normalized =
      lastComma > lastDot
        ? trimmed.replace(/\./g, "").replace(",", ".")
        : trimmed.replace(/,/g, "");
  } else if (lastComma !== -1) {
    normalized = trimmed.replace(",", ".");
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function resolveInterPaymentMethod(origemRecebimento?: unknown): "pix" | "boleto" {
  return String(origemRecebimento ?? "").toUpperCase().includes("PIX") ? "pix" : "boleto";
}

export function shiftYmdDays(ymd: string, deltaDays: number): string {
  const base = new Date(`${ymd}T00:00:00.000Z`);
  if (Number.isNaN(base.getTime())) {
    return ymd;
  }
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().slice(0, 10);
}

function normalizeValidYmd(value?: string | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== trimmed) {
    return null;
  }
  return trimmed;
}

/**
 * Resolve a data mínima efetiva (YYYY-MM-DD, inclusiva) para importação de extrato.
 * Prioriza a data de corte explícita da conta; se não configurada, usa a data do saldo inicial.
 */
export function resolveEffectiveStatementCutoffYmd(params: {
  statementSyncStartDateYmd?: string | null;
  openingBalanceDateYmd?: string | null;
}): string | null {
  return (
    normalizeValidYmd(params.statementSyncStartDateYmd) ??
    normalizeValidYmd(params.openingBalanceDateYmd) ??
    null
  );
}

/**
 * Calcula a janela [dataInicio, dataFim] da consulta de extrato no Banco Inter respeitando
 * a data de corte configurada (evitando reimportar histórico anterior ao saldo inicial).
 */
export function computeInterStatementWindow(params: {
  todayBrazilYmd: string;
  days?: number;
  cutoffYmd?: string | null;
}): {
  dataInicio: string;
  dataFim: string;
  skippedWholeWindow: boolean;
} {
  const clampedDays =
    params.days && params.days > 0 ? Math.min(Math.floor(params.days), 90) : 15;
  const dataFim = params.todayBrazilYmd;
  const rollingStart = shiftYmdDays(dataFim, -clampedDays);
  const cutoff = normalizeValidYmd(params.cutoffYmd);

  if (!cutoff) {
    return { dataInicio: rollingStart, dataFim, skippedWholeWindow: false };
  }

  if (cutoff > dataFim) {
    return { dataInicio: cutoff, dataFim, skippedWholeWindow: true };
  }

  return {
    dataInicio: cutoff > rollingStart ? cutoff : rollingStart,
    dataFim,
    skippedWholeWindow: false,
  };
}

const INTER_WEBHOOK_PROBE_PATH = "/api/webhooks/inter/cobranca/probe";
const REDIRECT_STATUSES = new Set([301, 302, 307, 308]);

/**
 * Resolve redirecionamentos HTTP (ex.: 308 apex -> www na Vercel) antes de registrar
 * o webhook no Banco Inter, que não segue redirects em callbacks.
 * Usa uma rota probe sem enviar o token secreto na requisição.
 */
export async function resolveCanonicalInterWebhookUrl(
  candidateUrl: string,
  fetcher: typeof fetch = fetch,
): Promise<{ url: string; redirectedFrom: string | null }> {
  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return { url: candidateUrl, redirectedFrom: null };
  }

  if (parsed.protocol !== "https:") {
    return { url: candidateUrl, redirectedFrom: null };
  }

  let probeUrl = new URL(INTER_WEBHOOK_PROBE_PATH, parsed.origin);

  for (let hop = 0; hop < 3; hop += 1) {
    try {
      const response = await fetcher(probeUrl.toString(), {
        method: "HEAD",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });

      if (!REDIRECT_STATUSES.has(response.status)) {
        break;
      }

      const location = response.headers.get("location");
      if (!location) {
        break;
      }

      const next = new URL(location, probeUrl);
      if (
        next.protocol !== "https:" ||
        next.pathname !== INTER_WEBHOOK_PROBE_PATH ||
        next.origin === probeUrl.origin
      ) {
        break;
      }

      probeUrl = next;
    } catch {
      break;
    }
  }

  if (probeUrl.origin !== parsed.origin) {
    const resolved = new URL(`${parsed.pathname}${parsed.search}`, probeUrl.origin).toString();
    return { url: resolved, redirectedFrom: candidateUrl };
  }

  return { url: candidateUrl, redirectedFrom: null };
}

export function maskInterWebhookUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length === 0) return parsed.origin;
    const last = segments[segments.length - 1] ?? "";
    const maskedLast = last.length > 6 ? `${last.slice(0, 4)}••••${last.slice(-4)}` : "••••••";
    segments[segments.length - 1] = maskedLast;
    return `${parsed.origin}/${segments.join("/")}`;
  } catch {
    return url;
  }
}

export type RawInterWebhookEvent = {
  codigoSolicitacao?: string;
  seuNumero?: string;
  situacao?: string;
  dataPagamento?: string;
  dataSituacao?: string;
  dataHoraSituacao?: string;
  valorTotalRecebido?: number | string | null;
  nossoNumero?: string;
  origemRecebimento?: string;
  cobranca?: RawInterWebhookEvent;
  boleto?: { nossoNumero?: string };
};

export function normalizeInterWebhookEvent(raw: RawInterWebhookEvent) {
  const nested = raw.cobranca ?? {};
  const rawReceived = raw.valorTotalRecebido ?? nested.valorTotalRecebido;
  const parsedReceived = parseInterAmount(rawReceived);

  return {
    codigoSolicitacao: raw.codigoSolicitacao ?? nested.codigoSolicitacao,
    seuNumero: raw.seuNumero ?? nested.seuNumero,
    situacao: raw.situacao ?? nested.situacao,
    dataPagamento:
      raw.dataPagamento ??
      nested.dataPagamento ??
      raw.dataSituacao ??
      nested.dataSituacao ??
      raw.dataHoraSituacao ??
      nested.dataHoraSituacao,
    valorTotalRecebido: parsedReceived,
    nossoNumero:
      raw.nossoNumero ??
      nested.nossoNumero ??
      raw.boleto?.nossoNumero ??
      nested.boleto?.nossoNumero,
    paymentMethod: resolveInterPaymentMethod(
      raw.origemRecebimento ?? nested.origemRecebimento,
    ),
  };
}

export type InterStatementCandidate = {
  id: string;
  postedAtYmd: string;
  amount: number;
  description: string;
  documentNumber?: string | null;
};

export type InterSettlementMatchTarget = {
  paymentDateYmd: string;
  receivedAmount: number;
  clientName?: string | null;
  nossoNumero?: string | null;
  pixTxid?: string | null;
};

const NAME_STOPWORDS = new Set([
  "de",
  "da",
  "do",
  "dos",
  "das",
  "ltda",
  "eireli",
  "epp",
  "spe",
  "sa",
  "me",
  "ss",
]);

function normalizeAlphaNum(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function onlyDigitsStr(value?: string | null): string {
  return (value ?? "").replace(/\D/g, "");
}

function diffYmdDaysAbs(aYmd: string, bYmd: string): number {
  const a = Date.parse(`${aYmd}T00:00:00.000Z`);
  const b = Date.parse(`${bYmd}T00:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 9999;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

function matchesClientNameInDescription(
  description: string,
  clientName?: string | null,
): boolean {
  const normClient = normalizeAlphaNum(clientName ?? "");
  const normDesc = normalizeAlphaNum(description);
  if (!normClient || !normDesc) return false;

  if (normClient.length >= 4 && normDesc.includes(normClient)) {
    return true;
  }

  const clientTokens = normClient
    .split(" ")
    .filter((token) => token.length >= 3 && !NAME_STOPWORDS.has(token));

  if (clientTokens.length === 0) return false;

  const descWords = new Set(normDesc.split(" "));

  if (clientTokens.length === 1) {
    const single = clientTokens[0]!;
    return single.length >= 4 && descWords.has(single);
  }

  let matchedCount = 0;
  for (const token of clientTokens) {
    if (descWords.has(token)) {
      matchedCount += 1;
    }
  }

  return matchedCount >= 2;
}

function matchStrengthStatementToSettlement(
  entry: {
    postedAtYmd: string;
    amount: number;
    description: string;
    documentNumber?: string | null;
  },
  target: InterSettlementMatchTarget,
): "identifier" | "name" | null {
  if (entry.amount <= 0 || target.receivedAmount <= 0) return null;
  if (Math.abs(entry.amount - target.receivedAmount) > 0.01) return null;
  if (diffYmdDaysAbs(entry.postedAtYmd, target.paymentDateYmd) > 5) return null;

  const nossoDigits = onlyDigitsStr(target.nossoNumero);
  if (nossoDigits.length >= 5) {
    const docDigits = onlyDigitsStr(entry.documentNumber);
    const descDigits = onlyDigitsStr(entry.description);
    if (docDigits === nossoDigits || descDigits.includes(nossoDigits)) {
      return "identifier";
    }
  }

  const txid = target.pixTxid?.trim().toLowerCase() ?? "";
  if (txid.length >= 10) {
    const descLower = entry.description.toLowerCase();
    const docLower = (entry.documentNumber ?? "").toLowerCase();
    if (descLower.includes(txid) || docLower.includes(txid)) {
      return "identifier";
    }
  }

  if (matchesClientNameInDescription(entry.description, target.clientName)) {
    return "name";
  }

  return null;
}

/**
 * Localiza, sem ambiguidade, um lançamento já importado no extrato bancário que corresponde
 * à baixa automática de um título Inter (evitando duplicidade no saldo contábil).
 */
export function findMatchingStatementTransactionForInterSettlement<
  T extends InterStatementCandidate,
>(candidates: T[], target: InterSettlementMatchTarget): T | null {
  const idMatches: T[] = [];
  const nameMatches: T[] = [];

  for (const candidate of candidates) {
    const strength = matchStrengthStatementToSettlement(candidate, target);
    if (strength === "identifier") {
      idMatches.push(candidate);
    } else if (strength === "name") {
      nameMatches.push(candidate);
    }
  }

  if (idMatches.length === 1) return idMatches[0]!;
  if (idMatches.length === 0 && nameMatches.length === 1) return nameMatches[0]!;
  return null;
}

/**
 * Localiza, sem ambiguidade, uma baixa sintética Inter (inter_webhook / inter_sync) que já
 * representa um lançamento vindo da API de extrato bancário.
 */
export function findMatchingSyntheticSettlementForStatementEntry<
  T extends InterSettlementMatchTarget & { id: string },
>(
  entry: {
    postedAtYmd: string;
    amount: number;
    description: string;
    documentNumber?: string | null;
  },
  settlements: T[],
): T | null {
  const idMatches: T[] = [];
  const nameMatches: T[] = [];

  for (const settlement of settlements) {
    const strength = matchStrengthStatementToSettlement(entry, settlement);
    if (strength === "identifier") {
      idMatches.push(settlement);
    } else if (strength === "name") {
      nameMatches.push(settlement);
    }
  }

  if (idMatches.length === 1) return idMatches[0]!;
  if (idMatches.length === 0 && nameMatches.length === 1) return nameMatches[0]!;
  return null;
}
