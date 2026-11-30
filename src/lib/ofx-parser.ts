export type ParsedOfxEntry = {
  postedAtYmd: string;
  amount: number;
  description: string;
  documentNumber: string | null;
  externalFitId: string | null;
  trnType: string | null;
};

export type ParsedOfxStatement = {
  entries: ParsedOfxEntry[];
  bankId: string | null;
  accountId: string | null;
  currency: string | null;
  startDateYmd: string | null;
  endDateYmd: string | null;
  ledgerBalance: number | null;
};

const DEBIT_TRN_TYPES = new Set([
  "DEBIT",
  "FEE",
  "SRVCHG",
  "PAYMENT",
  "DIRECTDEBIT",
  "ATM",
  "POS",
  "CHECK",
]);

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

/**
 * Decodifica bytes de arquivo OFX respeitando cabeçalhos CHARSET:1252 / ISO-8859-1
 * comuns em bancos brasileiros (Itaú, Bradesco, BB, Santander, Inter, Nubank)
 * com fallback seguro de UTF-8 para Windows-1252.
 */
export function decodeOfxBuffer(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";

  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }

  // Inspeciona cabeçalho ASCII inicial para detectar encoding declarado
  const headerSlice = bytes.subarray(0, Math.min(bytes.length, 1024));
  const asciiHeader = new TextDecoder("latin1").decode(headerSlice).toUpperCase();

  const declaresUtf8 =
    asciiHeader.includes("CHARSET:UTF-8") ||
    asciiHeader.includes("CHARSET:UTF8") ||
    asciiHeader.includes("ENCODING:UTF-8") ||
    asciiHeader.includes('ENCODING="UTF-8"');

  const declaresLatin =
    asciiHeader.includes("CHARSET:1252") ||
    asciiHeader.includes("CHARSET:ISO-8859-1") ||
    asciiHeader.includes("CHARSET:NONE") ||
    asciiHeader.includes('ENCODING="ISO-8859-1"') ||
    asciiHeader.includes('ENCODING="WINDOWS-1252"');

  if (declaresLatin && !declaresUtf8) {
    return new TextDecoder("windows-1252").decode(bytes);
  }

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function extractOfxTag(block: string, tag: string): string | null {
  const xmlRegex = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i");
  const xmlMatch = block.match(xmlRegex);
  if (xmlMatch?.[1] !== undefined) {
    const cleaned = decodeXmlEntities(xmlMatch[1]).replace(/\s+/g, " ").trim();
    return cleaned.length > 0 ? cleaned : null;
  }

  const sgmlRegex = new RegExp(`<${tag}>([^<\\r\\n]+)`, "i");
  const sgmlMatch = block.match(sgmlRegex);
  if (sgmlMatch?.[1] !== undefined) {
    const cleaned = decodeXmlEntities(sgmlMatch[1]).replace(/\s+/g, " ").trim();
    return cleaned.length > 0 ? cleaned : null;
  }

  return null;
}

export function parseOfxDateYmd(raw: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length < 8) return null;

  const year = Number(digits.slice(0, 4));
  const month = Number(digits.slice(4, 6));
  const day = Number(digits.slice(6, 8));
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseOfxAmount(raw: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let normalized = cleaned;

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // Formato brasileiro: 1.234,56
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      // Formato americano: 1,234.56
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    normalized = cleaned.replace(",", ".");
  }

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
}

function normalizeDocumentNumber(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed || /^0+$/.test(trimmed)) return null;
  return trimmed.slice(0, 128);
}

/**
 * Parser puro de extratos OFX/OFC (SGML v1 e XML v2), compatível com
 * bancos brasileiros (Inter, Itaú, Bradesco, BB, Santander, Caixa, Nubank, Sicoob, Sicredi).
 */
export function parseOfxStatement(rawContent: string): ParsedOfxStatement {
  const content = rawContent.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const entries: ParsedOfxEntry[] = [];

  const blockRegex = /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>|$))/gi;
  let match: RegExpExecArray | null = blockRegex.exec(content);

  while (match !== null) {
    const block = match[1] ?? "";
    const trnType = extractOfxTag(block, "TRNTYPE")?.toUpperCase() ?? null;
    const postedAtYmd = parseOfxDateYmd(extractOfxTag(block, "DTPOSTED"));
    const parsedAmount = parseOfxAmount(extractOfxTag(block, "TRNAMT"));

    if (postedAtYmd && parsedAmount !== null && parsedAmount !== 0) {
      const signedAmount =
        trnType && DEBIT_TRN_TYPES.has(trnType) && parsedAmount > 0
          ? -Math.abs(parsedAmount)
          : parsedAmount;

      const name = extractOfxTag(block, "NAME");
      const memo = extractOfxTag(block, "MEMO");
      const fitId = extractOfxTag(block, "FITID");
      const checkNum = extractOfxTag(block, "CHECKNUM");
      const refNum = extractOfxTag(block, "REFNUM");

      let description = "Lançamento bancário";
      if (name && memo) {
        const nameLower = name.toLowerCase();
        const memoLower = memo.toLowerCase();
        if (memoLower.includes(nameLower)) {
          description = memo;
        } else if (nameLower.includes(memoLower)) {
          description = name;
        } else {
          description = `${name} — ${memo}`;
        }
      } else if (memo) {
        description = memo;
      } else if (name) {
        description = name;
      }

      entries.push({
        postedAtYmd,
        amount: signedAmount,
        description: description.slice(0, 500),
        documentNumber: normalizeDocumentNumber(checkNum ?? refNum),
        externalFitId: fitId ? `ofx:${fitId.slice(0, 140)}` : null,
        trnType,
      });
    }

    match = blockRegex.exec(content);
  }

  const ledgerBlockMatch = content.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|$)/i);
  const ledgerBalance = ledgerBlockMatch
    ? parseOfxAmount(extractOfxTag(ledgerBlockMatch[1] ?? "", "BALAMT"))
    : null;

  return {
    entries,
    bankId: extractOfxTag(content, "BANKID"),
    accountId: extractOfxTag(content, "ACCTID"),
    currency: extractOfxTag(content, "CURDEF"),
    startDateYmd: parseOfxDateYmd(extractOfxTag(content, "DTSTART")),
    endDateYmd: parseOfxDateYmd(extractOfxTag(content, "DTEND")),
    ledgerBalance,
  };
}
