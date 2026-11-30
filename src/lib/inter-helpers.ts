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

export type RawInterWebhookEvent = {
  codigoSolicitacao?: string;
  seuNumero?: string;
  situacao?: string;
  dataPagamento?: string;
  dataSituacao?: string;
  dataHoraSituacao?: string;
  valorTotalRecebido?: number | string;
  nossoNumero?: string;
  origemRecebimento?: string;
  cobranca?: RawInterWebhookEvent;
  boleto?: { nossoNumero?: string };
};

export function normalizeInterWebhookEvent(raw: RawInterWebhookEvent) {
  const nested = raw.cobranca ?? {};
  const origem = String(
    raw.origemRecebimento ?? nested.origemRecebimento ?? "",
  ).toUpperCase();
  const rawReceived = raw.valorTotalRecebido ?? nested.valorTotalRecebido;
  const parsedReceived =
    rawReceived !== undefined && rawReceived !== null && rawReceived !== ""
      ? Number(rawReceived)
      : undefined;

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
    valorTotalRecebido:
      parsedReceived !== undefined && Number.isFinite(parsedReceived)
        ? parsedReceived
        : undefined,
    nossoNumero:
      raw.nossoNumero ??
      nested.nossoNumero ??
      raw.boleto?.nossoNumero ??
      nested.boleto?.nossoNumero,
    paymentMethod: origem.includes("PIX") ? ("pix" as const) : ("boleto" as const),
  };
}
