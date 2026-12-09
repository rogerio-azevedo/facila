import "server-only";

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import tls from "node:tls";

import { Agent, request } from "undici";

import { SEFAZ_SOAP_META, type SefazServiceName } from "@/lib/nfe/uf-ibge";

export type SefazTransportErrorKind =
  | "timeout"
  | "tls_error"
  | "http_5xx"
  | "http_4xx"
  | "network"
  | "soap_fault";

export class SefazTransportError extends Error {
  readonly kind: SefazTransportErrorKind;
  readonly statusCode?: number;
  readonly retryable: boolean;

  constructor(
    message: string,
    opts: {
      kind: SefazTransportErrorKind;
      statusCode?: number;
      retryable?: boolean;
      cause?: unknown;
    },
  ) {
    super(message, { cause: opts.cause });
    this.name = "SefazTransportError";
    this.kind = opts.kind;
    this.statusCode = opts.statusCode;
    this.retryable =
      opts.retryable ??
      (opts.kind === "timeout" || opts.kind === "http_5xx" || opts.kind === "network");
  }
}

type CachedAgent = {
  agent: Agent;
  lastUsedAt: number;
};

const MAX_CACHED_AGENTS = 32;
const agentCache = new Map<string, CachedAgent>();
let cachedCaList: string[] | null = null;

function loadTrustedCaCertificates(): string[] {
  if (cachedCaList) return cachedCaList;

  const base = [...tls.rootCertificates];
  const candidatePaths = [
    path.join(process.cwd(), "src", "server", "nfe", "certs", "icp-brasil-chain.pem"),
    path.join(process.cwd(), "apps", "web", "src", "server", "nfe", "certs", "icp-brasil-chain.pem"),
  ];

  for (const pemPath of candidatePaths) {
    if (fs.existsSync(pemPath)) {
      const content = fs.readFileSync(pemPath, "utf8");
      const blocks = content.match(
        /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g,
      );
      if (blocks && blocks.length > 0) {
        base.push(...blocks);
      }
      break;
    }
  }

  cachedCaList = base;
  return base;
}

function getOrCreateMtlsAgent(certPem: string, keyPem: string): Agent {
  const fingerprint = crypto
    .createHash("sha256")
    .update(certPem)
    .update(keyPem)
    .digest("hex");

  const existing = agentCache.get(fingerprint);
  if (existing) {
    existing.lastUsedAt = Date.now();
    return existing.agent;
  }

  if (agentCache.size >= MAX_CACHED_AGENTS) {
    let oldestKey: string | null = null;
    let oldestTs = Infinity;
    for (const [k, v] of agentCache.entries()) {
      if (v.lastUsedAt < oldestTs) {
        oldestTs = v.lastUsedAt;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const victim = agentCache.get(oldestKey);
      agentCache.delete(oldestKey);
      void victim?.agent.close();
    }
  }

  // SEFAZ Web Services exigem TLS mútuo sobre HTTP/1.1 (HTTP/2 causa falhas de stream)
  const agent = new Agent({
    allowH2: false,
    keepAliveTimeout: 15_000,
    keepAliveMaxTimeout: 30_000,
    connect: {
      cert: certPem,
      key: keyPem,
      ca: loadTrustedCaCertificates(),
      rejectUnauthorized: true,
      ALPNProtocols: ["http/1.1"],
    },
  });

  agentCache.set(fingerprint, { agent, lastUsedAt: Date.now() });
  return agent;
}

export function buildSoap12Envelope(service: SefazServiceName, payloadXml: string): string {
  const { wsdlNamespace } = SEFAZ_SOAP_META[service];
  const cleanPayload = payloadXml.replace(/^\s*<\?xml[^?]*\?>\s*/i, "").trim();

  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<soap12:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
    `xmlns:xsd="http://www.w3.org/2001/XMLSchema" ` +
    `xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">` +
    `<soap12:Body>` +
    `<nfeDadosMsg xmlns="${wsdlNamespace}">${cleanPayload}</nfeDadosMsg>` +
    `</soap12:Body>` +
    `</soap12:Envelope>`
  );
}

export async function sendSefazSoapRequest(params: {
  url: string;
  service: SefazServiceName;
  payloadXml: string;
  certPem: string;
  keyPem: string;
  timeoutMs?: number;
}): Promise<{ statusCode: number; responseXml: string }> {
  const timeoutMs = params.timeoutMs ?? 25_000;
  const { soapAction } = SEFAZ_SOAP_META[params.service];
  const envelope = buildSoap12Envelope(params.service, params.payloadXml);
  const dispatcher = getOrCreateMtlsAgent(params.certPem, params.keyPem);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await request(params.url, {
      method: "POST",
      dispatcher,
      headers: {
        "content-type": `application/soap+xml; charset=utf-8; action="${soapAction}"`,
        accept: "application/soap+xml, text/xml, application/xml",
      },
      body: envelope,
      headersTimeout: timeoutMs,
      bodyTimeout: timeoutMs,
      signal: controller.signal,
    });

    const responseXml = await res.body.text();

    if (res.statusCode >= 500) {
      throw new SefazTransportError(
        `SEFAZ retornou HTTP ${res.statusCode} em ${params.service}.`,
        {
          kind: "http_5xx",
          statusCode: res.statusCode,
          retryable: true,
        },
      );
    }

    if (res.statusCode >= 400) {
      throw new SefazTransportError(
        `SEFAZ recusou a requisição HTTP ${res.statusCode} em ${params.service}.`,
        {
          kind: "http_4xx",
          statusCode: res.statusCode,
          retryable: false,
        },
      );
    }

    if (/<(?:[a-z0-9]+:)?Fault[\s>]/i.test(responseXml)) {
      const reasonMatch =
        /<(?:[a-z0-9]+:)?Text[^>]*>([^<]+)<\/(?:[a-z0-9]+:)?Text>/i.exec(responseXml) ??
        /<faultstring[^>]*>([^<]+)<\/faultstring>/i.exec(responseXml);
      throw new SefazTransportError(
        `SOAP Fault da SEFAZ (${params.service}): ${reasonMatch?.[1]?.trim() ?? "Falha no serviço"}`,
        {
          kind: "soap_fault",
          statusCode: res.statusCode,
          retryable: true,
        },
      );
    }

    return { statusCode: res.statusCode, responseXml };
  } catch (err) {
    if (err instanceof SefazTransportError) throw err;

    const msg = err instanceof Error ? err.message : String(err);
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code ?? "")
        : "";

    if (
      controller.signal.aborted ||
      code.includes("TIMEOUT") ||
      msg.toLowerCase().includes("abort") ||
      msg.toLowerCase().includes("timeout")
    ) {
      throw new SefazTransportError(
        `Tempo esgotado (${Math.round(timeoutMs / 1000)}s) aguardando resposta da SEFAZ (${params.service}).`,
        { kind: "timeout", retryable: true, cause: err },
      );
    }

    if (
      code.startsWith("ERR_TLS") ||
      code.includes("CERT") ||
      msg.toLowerCase().includes("certificate") ||
      msg.toLowerCase().includes("handshake")
    ) {
      throw new SefazTransportError(
        `Falha de handshake TLS/mTLS com a SEFAZ (${params.service}): ${msg}`,
        { kind: "tls_error", retryable: false, cause: err },
      );
    }

    throw new SefazTransportError(
      `Falha de rede ao comunicar com a SEFAZ (${params.service}): ${msg}`,
      { kind: "network", retryable: true, cause: err },
    );
  } finally {
    clearTimeout(timer);
  }
}
