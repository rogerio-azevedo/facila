import { describe, expect, it } from "vitest";

import {
  certificateMatchesIssuerCnpj,
  extractCertificateIdentityFromDer,
  extractCnpjFromCertificateDer,
  extractCnpjFromCertificatePem,
  extractCnpjFromSubjectCn,
  extractCpfFromSubjectCn,
  extractHolderNameFromSubjectCn,
  formatCnpjDisplay,
  formatCpfDisplay,
  normalizeCnpjValue,
} from "@/lib/certificate-cnpj";

function tlv(tag: number, content: Buffer): Buffer {
  const len = content.length;
  if (len < 128) {
    return Buffer.concat([Buffer.from([tag, len]), content]);
  }
  const lenBytes: number[] = [];
  let remaining = len;
  while (remaining > 0) {
    lenBytes.unshift(remaining & 0xff);
    remaining >>= 8;
  }
  return Buffer.concat([Buffer.from([tag, 0x80 | lenBytes.length, ...lenBytes]), content]);
}

function buildMockCertificateDerWithSanOtherName(oidBytes: Buffer, valueTag: number, value: string): Buffer {
  // OtherName ::= [0] SEQUENCE { type-id OBJECT IDENTIFIER, value [0] EXPLICIT ANY }
  const oid = tlv(0x06, oidBytes);
  const innerString = tlv(valueTag, Buffer.from(value, "utf8"));
  const explicitValue = tlv(0xa0, innerString);
  const otherName = tlv(0xa0, Buffer.concat([oid, explicitValue]));
  const generalNames = tlv(0x30, otherName);
  // Extensão SubjectAltName (2.5.29.17 -> 55 1d 11) encapsulada em OCTET STRING (0x04)
  const sanOid = tlv(0x06, Buffer.from([0x55, 0x1d, 0x11]));
  const extnValue = tlv(0x04, generalNames);
  const extension = tlv(0x30, Buffer.concat([sanOid, extnValue]));
  const extensions = tlv(0xa3, tlv(0x30, extension));
  return tlv(0x30, tlv(0x30, extensions));
}

describe("certificate-cnpj", () => {
  it("extracts numeric CNPJ from ICP-Brasil OID 2.16.76.1.3.3 inside SAN OCTET STRING", () => {
    const der = buildMockCertificateDerWithSanOtherName(
      Buffer.from([0x60, 0x4c, 0x01, 0x03, 0x03]),
      0x13, // PrintableString
      "12345678000195",
    );

    const pem = [
      "-----BEGIN CERTIFICATE-----",
      der.toString("base64"),
      "-----END CERTIFICATE-----",
    ].join("\n");

    const extracted = extractCnpjFromCertificatePem(pem, "OUTRA EMPRESA:99999999000191");
    expect(extracted).toEqual({
      cnpj: "12345678000195",
      source: "icp_oid",
      isCpfCertificate: false,
    });
  });

  it("extracts 2026 alphanumeric CNPJ from ICP-Brasil OID 2.16.76.1.3.3 encoded as OCTET STRING", () => {
    const der = buildMockCertificateDerWithSanOtherName(
      Buffer.from([0x60, 0x4c, 0x01, 0x03, 0x03]),
      0x04, // OCTET STRING
      "12abc345000195",
    );

    const extracted = extractCnpjFromCertificateDer(der);
    expect(extracted).toEqual({
      cnpj: "12ABC345000195",
      source: "icp_oid",
      isCpfCertificate: false,
    });
  });

  it("detects e-CPF certificate via ICP-Brasil OID 2.16.76.1.3.1 when no CNPJ exists", () => {
    const der = buildMockCertificateDerWithSanOtherName(
      Buffer.from([0x60, 0x4c, 0x01, 0x03, 0x01]),
      0x04,
      "010119901234567890100000000000000000000000000",
    );

    const extracted = extractCnpjFromCertificateDer(der, "JOAO DA SILVA:12345678901");
    expect(extracted).toEqual({
      cnpj: null,
      source: null,
      isCpfCertificate: true,
    });
  });

  it("falls back to Subject CN for colon-separated and formatted CNPJs", () => {
    expect(extractCnpjFromSubjectCn("FACILA TECH LTDA:11222333000181")).toBe("11222333000181");
    expect(extractCnpjFromSubjectCn("FACILA TECH 11.222.333/0001-81")).toBe("11222333000181");
    expect(extractCnpjFromSubjectCn("FACILA TECH:12AB34CD000195")).toBe("12AB34CD000195");
    expect(extractCnpjFromSubjectCn("SEM DOCUMENTO")).toBeNull();
  });

  it("compares normalized CNPJs and formats display values", () => {
    expect(normalizeCnpjValue("11.222.333/0001-81")).toBe("11222333000181");
    expect(certificateMatchesIssuerCnpj("11.222.333/0001-81", "11222333000181")).toBe(true);
    expect(certificateMatchesIssuerCnpj("12abc345000195", "12.ABC.345/0001-95")).toBe(true);
    expect(certificateMatchesIssuerCnpj("99999999000191", "11222333000181")).toBe(false);
    expect(certificateMatchesIssuerCnpj(null, "11222333000181")).toBe(false);
    expect(formatCnpjDisplay("12abc345000195")).toBe("12.ABC.345/0001-95");
    expect(formatCpfDisplay("12345678901")).toBe("123.456.789-01");
  });

  it("extracts CPF and holder name from e-CPF ICP-Brasil OID 2.16.76.1.3.1 and Subject CN", () => {
    const der = buildMockCertificateDerWithSanOtherName(
      Buffer.from([0x60, 0x4c, 0x01, 0x03, 0x01]),
      0x04,
      "010119901234567890100000000000000000000000000",
    );

    expect(extractCertificateIdentityFromDer(der, "GRACIELA CONTADORA:12345678901")).toEqual({
      holderType: "cpf",
      document: "12345678901",
      holderName: "GRACIELA CONTADORA",
      source: "icp_oid",
    });

    expect(extractCpfFromSubjectCn("GRACIELA CONTADORA:12345678901")).toBe("12345678901");
    expect(extractCpfFromSubjectCn("GRACIELA 123.456.789-01")).toBe("12345678901");
    expect(extractHolderNameFromSubjectCn("CN=GRACIELA CONTADORA:12345678901")).toBe(
      "GRACIELA CONTADORA",
    );
  });
});
