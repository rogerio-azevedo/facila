import crypto from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  buildRfc3161TimeStampReq,
  getTsaConfigurationStatus,
  parseRfc3161TimeStampResp,
} from "@/server/contracts/tsa-rfc3161";

function derTag(tag: number, content: Buffer): Buffer {
  if (content.length >= 0x80) {
    throw new Error("Helper de teste suporta apenas comprimentos curtos (<128)");
  }
  return Buffer.concat([Buffer.from([tag, content.length]), content]);
}

function buildMockTimeStampResp(statusCode: number, includeToken = true): Buffer {
  const statusInt = derTag(0x02, Buffer.from([statusCode]));
  const statusInfo = derTag(0x30, statusInt);
  if (!includeToken) {
    return derTag(0x30, statusInfo);
  }
  // Mock CMS ContentInfo SEQUENCE (OID signedData + payload fictício)
  const cmsOid = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x07, 0x02]);
  const tokenSeq = derTag(0x30, Buffer.concat([cmsOid, derTag(0x04, Buffer.from("mock-tst"))]));
  return derTag(0x30, Buffer.concat([statusInfo, tokenSeq]));
}

describe("tsa-rfc3161", () => {
  const originalEnv = {
    FACILA_TSA_URL: process.env.FACILA_TSA_URL,
    FACILA_TSA_PROVIDER_LABEL: process.env.FACILA_TSA_PROVIDER_LABEL,
  };

  afterEach(() => {
    if (originalEnv.FACILA_TSA_URL === undefined) {
      delete process.env.FACILA_TSA_URL;
    } else {
      process.env.FACILA_TSA_URL = originalEnv.FACILA_TSA_URL;
    }
    if (originalEnv.FACILA_TSA_PROVIDER_LABEL === undefined) {
      delete process.env.FACILA_TSA_PROVIDER_LABEL;
    } else {
      process.env.FACILA_TSA_PROVIDER_LABEL = originalEnv.FACILA_TSA_PROVIDER_LABEL;
    }
  });

  it("gera TimeStampReq ASN.1 DER válido com SHA-256, nonce positivo e certReq=TRUE", () => {
    const digest = crypto.createHash("sha256").update("contrato-facila-teste").digest();
    // Nonce com bit mais significativo ligado (0x81...) exige prefixo 0x00 no INTEGER ASN.1
    const nonce = Buffer.from([0x81, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88]);

    const req = buildRfc3161TimeStampReq(digest, nonce);

    // Outer SEQUENCE
    expect(req[0]).toBe(0x30);
    expect(req[1]).toBe(req.length - 2);

    // Contém OID SHA-256 (2.16.840.1.101.3.4.2.1)
    const sha256Oid = Buffer.from([
      0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01,
    ]);
    expect(req.includes(sha256Oid)).toBe(true);

    // Contém OCTET STRING com exatamente o digest SHA-256 de 32 bytes
    const expectedHashedMessage = Buffer.concat([Buffer.from([0x04, 0x20]), digest]);
    expect(req.includes(expectedHashedMessage)).toBe(true);

    // Contém nonce com prefixo positivo 0x00
    const expectedNonce = Buffer.concat([Buffer.from([0x02, 0x09, 0x00]), nonce]);
    expect(req.includes(expectedNonce)).toBe(true);

    // Termina com BOOLEAN TRUE (certReq = TRUE)
    expect(req.subarray(req.length - 3)).toEqual(Buffer.from([0x01, 0x01, 0xff]));
  });

  it("rejeita digest que não possua exatamente 32 bytes", () => {
    expect(() => buildRfc3161TimeStampReq(Buffer.from("curto"))).toThrow(
      /32 bytes/i,
    );
  });

  it("interpreta TimeStampResp válida com PKIStatus=0 (granted) e extrai TimeStampToken", () => {
    const resp = buildMockTimeStampResp(0, true);
    const parsed = parseRfc3161TimeStampResp(resp);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.statusCode).toBe(0);
      expect(parsed.timeStampTokenDer[0]).toBe(0x30);
      expect(parsed.timeStampTokenDer.includes(Buffer.from("mock-tst"))).toBe(true);
    }
  });

  it("aceita PKIStatus=1 (grantedWithMods)", () => {
    const resp = buildMockTimeStampResp(1, true);
    const parsed = parseRfc3161TimeStampResp(resp);

    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.statusCode).toBe(1);
    }
  });

  it("rejeita PKIStatus=2 (rejection)", () => {
    const resp = buildMockTimeStampResp(2, false);
    const parsed = parseRfc3161TimeStampResp(resp);

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.statusCode).toBe(2);
      expect(parsed.error).toMatch(/PKIStatus=2/);
    }
  });

  it("rejeita resposta granted sem TimeStampToken CMS", () => {
    const resp = buildMockTimeStampResp(0, false);
    const parsed = parseRfc3161TimeStampResp(resp);

    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error).toMatch(/TimeStampToken/i);
    }
  });

  it("rejeita payload binário malformado ou truncado", () => {
    expect(parseRfc3161TimeStampResp(Buffer.from([0x04, 0x02, 0x01, 0x02])).ok).toBe(false);
    expect(parseRfc3161TimeStampResp(Buffer.from([0x30, 0x50, 0x01])).ok).toBe(false);
  });

  it("reporta status de configuração TSA conforme variáveis de ambiente", () => {
    delete process.env.FACILA_TSA_URL;
    expect(getTsaConfigurationStatus()).toEqual({
      configured: false,
      providerLabel: "Não configurado",
      endpointHost: null,
    });

    process.env.FACILA_TSA_URL = "https://tsa.act.exemplo.com.br/rfc3161";
    process.env.FACILA_TSA_PROVIDER_LABEL = "ACT ICP-Brasil Homologada";
    expect(getTsaConfigurationStatus()).toEqual({
      configured: true,
      providerLabel: "ACT ICP-Brasil Homologada",
      endpointHost: "tsa.act.exemplo.com.br",
    });
  });
});
