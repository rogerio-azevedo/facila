import "server-only";

import crypto from "node:crypto";

export type TsaConfigurationStatus = {
  configured: boolean;
  providerLabel: string;
  endpointHost: string | null;
};

export type Rfc3161TimestampResult =
  | {
      stamped: true;
      provider: string;
      stampedAt: Date;
      tokenDerBase64: string;
      messageImprintSha256: string;
    }
  | {
      stamped: false;
      reason: string;
    };

// --- Encoder / Parser ASN.1 DER minimalista e estrito para RFC 3161 ---

function encodeDerLength(length: number): Buffer {
  if (length < 0x80) {
    return Buffer.from([length]);
  }
  const bytes: number[] = [];
  let rem = length;
  while (rem > 0) {
    bytes.unshift(rem & 0xff);
    rem >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), encodeDerLength(content.length), content]);
}

function derSequence(items: Buffer[]): Buffer {
  return derTag(0x30, Buffer.concat(items));
}

function derIntegerFromBytes(unsignedBytes: Buffer): Buffer {
  // Remove zeros à esquerda redundantes e garante bit de sinal positivo (0x00 prefix)
  let start = 0;
  while (start < unsignedBytes.length - 1 && unsignedBytes[start] === 0) {
    start += 1;
  }
  let slice = unsignedBytes.subarray(start);
  if ((slice[0]! & 0x80) !== 0) {
    slice = Buffer.concat([Buffer.from([0x00]), slice]);
  }
  return derTag(0x02, slice);
}

// OID 2.16.840.1.101.3.4.2.1 (SHA-256) codificado em DER
const SHA256_OID_DER = Buffer.from([
  0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01,
]);
const DER_NULL = Buffer.from([0x05, 0x00]);
const DER_BOOLEAN_TRUE = Buffer.from([0x01, 0x01, 0xff]);

/**
 * Constrói uma requisição binária ASN.1 DER `TimeStampReq` conforme RFC 3161 §2.4.1
 * usando SHA-256 + nonce aleatório de 64 bits + certReq = TRUE.
 */
export function buildRfc3161TimeStampReq(
  sha256Digest: Buffer,
  nonceBytes: Buffer = crypto.randomBytes(8),
): Buffer {
  if (sha256Digest.length !== 32) {
    throw new Error("SHA-256 digest deve ter exatamente 32 bytes.");
  }

  const version = derIntegerFromBytes(Buffer.from([0x01]));
  const hashAlgorithm = derSequence([SHA256_OID_DER, DER_NULL]);
  const hashedMessage = derTag(0x04, sha256Digest);
  const messageImprint = derSequence([hashAlgorithm, hashedMessage]);
  const nonce = derIntegerFromBytes(nonceBytes);

  return derSequence([version, messageImprint, nonce, DER_BOOLEAN_TRUE]);
}

type DerElement = {
  tag: number;
  headerLength: number;
  contentLength: number;
  totalLength: number;
  content: Buffer;
  raw: Buffer;
};

function readDerElement(buf: Buffer, offset: number): DerElement | null {
  if (offset + 2 > buf.length) return null;
  const tag = buf[offset]!;
  const lenByte = buf[offset + 1]!;
  let contentLength = 0;
  let headerLength = 2;

  if ((lenByte & 0x80) === 0) {
    contentLength = lenByte;
  } else {
    const numOctets = lenByte & 0x7f;
    if (numOctets === 0 || numOctets > 4 || offset + 2 + numOctets > buf.length) {
      return null;
    }
    for (let i = 0; i < numOctets; i += 1) {
      contentLength = (contentLength << 8) | buf[offset + 2 + i]!;
    }
    headerLength = 2 + numOctets;
  }

  const totalLength = headerLength + contentLength;
  if (offset + totalLength > buf.length) return null;

  return {
    tag,
    headerLength,
    contentLength,
    totalLength,
    content: buf.subarray(offset + headerLength, offset + totalLength),
    raw: buf.subarray(offset, offset + totalLength),
  };
}

/**
 * Valida a resposta binária ASN.1 DER `TimeStampResp` conforme RFC 3161 §2.4.2.
 * Verifica se PKIStatus ∈ {0 (granted), 1 (grantedWithMods)} e extrai o TimeStampToken (CMS).
 */
export function parseRfc3161TimeStampResp(respBuffer: Buffer):
  | { ok: true; statusCode: number; timeStampTokenDer: Buffer }
  | { ok: false; statusCode: number | null; error: string } {
  const outer = readDerElement(respBuffer, 0);
  if (!outer || outer.tag !== 0x30) {
    return { ok: false, statusCode: null, error: "Resposta TSA não é uma SEQUENCE ASN.1 válida." };
  }

  // Elemento 1: PKIStatusInfo ::= SEQUENCE { status INTEGER, ... }
  const statusInfo = readDerElement(outer.content, 0);
  if (!statusInfo || statusInfo.tag !== 0x30) {
    return { ok: false, statusCode: null, error: "PKIStatusInfo ausente na resposta TSA." };
  }

  const statusInt = readDerElement(statusInfo.content, 0);
  if (!statusInt || statusInt.tag !== 0x02 || statusInt.content.length === 0) {
    return { ok: false, statusCode: null, error: "Código PKIStatus inválido na resposta TSA." };
  }

  const statusCode = statusInt.content[statusInt.content.length - 1]!;
  if (statusCode !== 0 && statusCode !== 1) {
    return {
      ok: false,
      statusCode,
      error: `Autoridade de Carimbo do Tempo recusou a solicitação (PKIStatus=${statusCode}).`,
    };
  }

  // Elemento 2 (opcional quando rejeitado, obrigatório quando granted): TimeStampToken (ContentInfo SEQUENCE)
  const tokenEl = readDerElement(outer.content, statusInfo.totalLength);
  if (!tokenEl || tokenEl.tag !== 0x30) {
    return {
      ok: false,
      statusCode,
      error: "TimeStampToken CMS ausente na resposta da ACT.",
    };
  }

  return {
    ok: true,
    statusCode,
    timeStampTokenDer: Buffer.from(tokenEl.raw),
  };
}

export function getTsaConfigurationStatus(): TsaConfigurationStatus {
  const url = process.env.FACILA_TSA_URL?.trim();
  if (!url) {
    return {
      configured: false,
      providerLabel: "Não configurado",
      endpointHost: null,
    };
  }

  let host: string | null = null;
  try {
    host = new URL(url).host;
  } catch {
    host = url;
  }

  return {
    configured: true,
    providerLabel: process.env.FACILA_TSA_PROVIDER_LABEL?.trim() || "ACT RFC 3161",
    endpointHost: host,
  };
}

/**
 * Solicita um Carimbo do Tempo oficial RFC 3161 (ACT ICP-Brasil / TSA) sobre o hash SHA-256
 * do PDF final assinado. Apenas o hash (32 bytes) trafega na rede — o documento nunca sai do servidor.
 */
export async function requestRfc3161TimestampForBuffer(
  pdfBuffer: Buffer,
): Promise<Rfc3161TimestampResult> {
  const tsaUrl = process.env.FACILA_TSA_URL?.trim();
  if (!tsaUrl) {
    return {
      stamped: false,
      reason: "FACILA_TSA_URL não configurada no ambiente.",
    };
  }

  const providerLabel = process.env.FACILA_TSA_PROVIDER_LABEL?.trim() || "ACT RFC 3161";
  const digest = crypto.createHash("sha256").update(pdfBuffer).digest();
  const reqDer = buildRfc3161TimeStampReq(digest);

  const headers: Record<string, string> = {
    "Content-Type": "application/timestamp-query",
    Accept: "application/timestamp-reply",
  };

  const bearer = process.env.FACILA_TSA_BEARER_TOKEN?.trim();
  const user = process.env.FACILA_TSA_USERNAME?.trim();
  const pass = process.env.FACILA_TSA_PASSWORD?.trim();
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  } else if (user && pass) {
    headers.Authorization = `Basic ${Buffer.from(`${user}:${pass}`, "utf8").toString("base64")}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    const response = await fetch(tsaUrl, {
      method: "POST",
      headers,
      body: new Uint8Array(reqDer),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!response.ok) {
      return {
        stamped: false,
        reason: `ACT respondeu HTTP ${response.status}.`,
      };
    }

    const respBuf = Buffer.from(await response.arrayBuffer());
    const parsed = parseRfc3161TimeStampResp(respBuf);
    if (!parsed.ok) {
      return { stamped: false, reason: parsed.error };
    }

    return {
      stamped: true,
      provider: providerLabel,
      stampedAt: new Date(),
      // Armazena a resposta RFC 3161 TimeStampResp completa (application/timestamp-reply),
      // compatível diretamente com `openssl ts -verify -in arquivo.tsr` e validadores ITI.
      tokenDerBase64: respBuf.toString("base64"),
      messageImprintSha256: digest.toString("hex"),
    };
  } catch (err) {
    console.warn("[tsa-rfc3161] Falha ao obter carimbo do tempo:", err);
    return {
      stamped: false,
      reason: err instanceof Error ? err.message : "Erro de rede ao consultar ACT.",
    };
  }
}
