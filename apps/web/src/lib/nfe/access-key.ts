import crypto from "node:crypto";

import { getUfFiscalMeta } from "./uf-ibge";

const FORBIDDEN_CNF = new Set([
  "00000000",
  "11111111",
  "22222222",
  "33333333",
  "44444444",
  "55555555",
  "66666666",
  "77777777",
  "88888888",
  "99999999",
  "12345678",
  "23456789",
  "34567890",
  "45678901",
  "56789012",
  "67890123",
  "78901234",
  "89012345",
  "90123456",
  "01234567",
  "98765432",
  "87654321",
]);

/**
 * Formata uma data no formato exigido pela NF-e 4.00 (`AAAA-MM-DDTHH:mm:ss-03:00`)
 * respeitando o fuso horário local da UF emissora.
 */
export function formatDhEmiForUf(date: Date, ufOrIbge: string): string {
  const { tzOffset } = getUfFiscalMeta(ufOrIbge);
  const sign = tzOffset.startsWith("-") ? -1 : 1;
  const [hoursStr, minsStr] = tzOffset.slice(1).split(":");
  const offsetMinutes = sign * (Number(hoursStr) * 60 + Number(minsStr ?? 0));

  const localMs = date.getTime() + offsetMinutes * 60_000;
  const local = new Date(localMs);

  const yyyy = String(local.getUTCFullYear()).padStart(4, "0");
  const mm = String(local.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(local.getUTCDate()).padStart(2, "0");
  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mi = String(local.getUTCMinutes()).padStart(2, "0");
  const ss = String(local.getUTCSeconds()).padStart(2, "0");

  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}${tzOffset}`;
}

/**
 * Gera um código numérico `cNF` de 8 dígitos seguro (CSPRNG), diferente de `nNF`
 * e bloqueando sequências triviais rejeitadas pela SEFAZ.
 */
export function generateSafeCNf(nNF: number): string {
  const nNfLast8 = String(nNF).padStart(8, "0").slice(-8);
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = String(crypto.randomInt(100_000, 99_999_999)).padStart(8, "0");
    if (candidate !== nNfLast8 && !FORBIDDEN_CNF.has(candidate)) {
      return candidate;
    }
  }
  return "48291736";
}

/**
 * Calcula o Dígito Verificador (Módulo 11, pesos 2..9 da direita para a esquerda)
 * compatível com CNPJ numérico atual e CNPJ alfanumérico (NT 2026.004: charCode - 48).
 */
export function computeNfeCheckDigit(key43: string): string {
  if (key43.length !== 43) {
    throw new Error(`A base da chave NF-e deve ter exatamente 43 caracteres (recebido ${key43.length}).`);
  }

  let weight = 2;
  let sum = 0;
  for (let i = key43.length - 1; i >= 0; i--) {
    const val = key43.charCodeAt(i) - 48;
    sum += val * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }

  const remainder = sum % 11;
  const dv = remainder === 0 || remainder === 1 ? 0 : 11 - remainder;
  return String(dv);
}

export function buildNfeAccessKey(params: {
  ufOrIbge: string;
  dhEmi: string;
  cnpj: string;
  model?: string;
  series: number;
  number: number;
  tpEmis?: number;
  cNf: string;
}): { accessKey: string; cDv: string; cUF: string } {
  const { cUF } = getUfFiscalMeta(params.ufOrIbge);
  // AAMM extraído diretamente de dhEmi (evita virada incorreta de mês em UTC)
  const match = /^(\d{4})-(\d{2})-/.exec(params.dhEmi);
  if (!match) {
    throw new Error(`dhEmi inválido: ${params.dhEmi}`);
  }
  const aamm = `${match[1]!.slice(2)}${match[2]!}`;
  const cleanCnpj = params.cnpj.replace(/[^0-9A-Za-z]/g, "").toUpperCase().padStart(14, "0");
  const mod = (params.model ?? "55").padStart(2, "0");
  const serie = String(params.series).padStart(3, "0");
  const nNf = String(params.number).padStart(9, "0");
  const tpEmis = String(params.tpEmis ?? 1);
  const cNf = params.cNf.padStart(8, "0");

  const key43 = `${cUF}${aamm}${cleanCnpj}${mod}${serie}${nNf}${tpEmis}${cNf}`;
  const cDv = computeNfeCheckDigit(key43);
  return { accessKey: `${key43}${cDv}`, cDv, cUF };
}

export function parseNfeAccessKey(accessKey: string): {
  cUF: string;
  aamm: string;
  cnpj: string;
  model: string;
  series: number;
  number: number;
  tpEmis: number;
  cNf: string;
  cDv: string;
} | null {
  const clean = accessKey.replace(/\s+/g, "");
  if (clean.length !== 44) return null;
  const expectedDv = computeNfeCheckDigit(clean.slice(0, 43));
  if (expectedDv !== clean[43]) return null;

  return {
    cUF: clean.slice(0, 2),
    aamm: clean.slice(2, 6),
    cnpj: clean.slice(6, 20),
    model: clean.slice(20, 22),
    series: Number(clean.slice(22, 25)),
    number: Number(clean.slice(25, 34)),
    tpEmis: Number(clean.slice(34, 35)),
    cNf: clean.slice(35, 43),
    cDv: clean.slice(43, 44),
  };
}

export function formatNfeAccessKeyGroups(accessKey: string): string {
  return accessKey.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}
