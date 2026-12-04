const PEM_CERT_REGEX =
  /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/;

// OIDs ICP-Brasil (DOC-ICP-04) codificados em ASN.1 DER (conteúdo sem tag/length):
// 2.16.76.1.3.3 -> e-CNPJ (2*40+16=0x60, 76=0x4c, 1=0x01, 3=0x03, 3=0x03)
const ICP_BRASIL_CNPJ_OID_DER = Buffer.from([0x60, 0x4c, 0x01, 0x03, 0x03]);
// 2.16.76.1.3.1 -> e-CPF (dados do titular pessoa física)
const ICP_BRASIL_CPF_OID_DER = Buffer.from([0x60, 0x4c, 0x01, 0x03, 0x01]);

const CNPJ_RAW_REGEX = /^[0-9A-Z]{12}[0-9]{2}$/;

const STRING_TAGS = new Set([
  0x04, // OCTET STRING
  0x0c, // UTF8String
  0x13, // PrintableString
  0x16, // IA5String
  0x1a, // VisibleString
]);

export type CertificateCnpjExtraction = {
  cnpj: string | null;
  source: "icp_oid" | "cn" | null;
  isCpfCertificate: boolean;
};

/**
 * Normaliza um CNPJ (numérico ou alfanumérico 2026) removendo máscara e convertendo para maiúsculas.
 */
export function normalizeCnpjValue(value: string): string {
  return value.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

export function isValidCnpjShape(value: string): boolean {
  const normalized = normalizeCnpjValue(value);
  return CNPJ_RAW_REGEX.test(normalized);
}

type Asn1Element = {
  tag: number;
  constructed: boolean;
  headerLength: number;
  contentStart: number;
  contentEnd: number;
  nextOffset: number;
};

function readAsn1Element(buffer: Buffer, offset: number, limit: number): Asn1Element | null {
  if (offset >= limit) {
    return null;
  }

  const tag = buffer[offset]!;
  // High-tag-number form não é esperado nos OIDs/SANs ICP-Brasil; aborta ramo com segurança.
  if ((tag & 0x1f) === 0x1f) {
    return null;
  }

  const constructed = (tag & 0x20) !== 0;
  if (offset + 1 >= limit) {
    return null;
  }

  const firstLenByte = buffer[offset + 1]!;
  let contentLength = 0;
  let lengthBytes = 1;

  if ((firstLenByte & 0x80) === 0) {
    contentLength = firstLenByte;
  } else {
    const numOctets = firstLenByte & 0x7f;
    if (numOctets === 0 || numOctets > 4 || offset + 2 + numOctets > limit) {
      return null;
    }
    for (let i = 0; i < numOctets; i += 1) {
      contentLength = (contentLength << 8) | buffer[offset + 2 + i]!;
    }
    lengthBytes = 1 + numOctets;
  }

  const headerLength = 1 + lengthBytes;
  const contentStart = offset + headerLength;
  const contentEnd = contentStart + contentLength;

  if (contentEnd > limit || contentLength < 0) {
    return null;
  }

  return {
    tag,
    constructed,
    headerLength,
    contentStart,
    contentEnd,
    nextOffset: contentEnd,
  };
}

function readChildren(buffer: Buffer, start: number, end: number): Asn1Element[] {
  const children: Asn1Element[] = [];
  let cursor = start;

  while (cursor < end) {
    const el = readAsn1Element(buffer, cursor, end);
    if (!el || el.nextOffset <= cursor) {
      break;
    }
    children.push(el);
    cursor = el.nextOffset;
  }

  return children;
}

function extractFirstStringValue(buffer: Buffer, element: Asn1Element): string | null {
  if (!element.constructed && STRING_TAGS.has(element.tag)) {
    return buffer.subarray(element.contentStart, element.contentEnd).toString("utf8").trim();
  }

  if (element.constructed) {
    const children = readChildren(buffer, element.contentStart, element.contentEnd);
    for (const child of children) {
      const found = extractFirstStringValue(buffer, child);
      if (found) {
        return found;
      }
    }
  }

  return null;
}

function scanDerForIcpBrasilIds(
  buffer: Buffer,
  start: number,
  end: number,
  result: { cnpj: string | null; hasCpfOid: boolean },
  depth = 0,
): void {
  if (depth > 16 || start >= end) {
    return;
  }

  const children = readChildren(buffer, start, end);

  for (let i = 0; i < children.length; i += 1) {
    const child = children[i]!;

    // Caso 1: OID diretamente seguido do valor [0] dentro de OtherName (SEQUENCE ou context-specific [0])
    if (child.tag === 0x06 && !child.constructed) {
      const oidBytes = buffer.subarray(child.contentStart, child.contentEnd);
      if (oidBytes.equals(ICP_BRASIL_CNPJ_OID_DER)) {
        const valueNode = children[i + 1];
        if (valueNode) {
          const rawValue = extractFirstStringValue(buffer, valueNode);
          if (rawValue) {
            const normalized = normalizeCnpjValue(rawValue);
            if (isValidCnpjShape(normalized)) {
              result.cnpj = normalized;
            }
          }
        }
      } else if (oidBytes.equals(ICP_BRASIL_CPF_OID_DER)) {
        result.hasCpfOid = true;
      }
    }

    // Caso 2: nó construído — desce recursivamente
    if (child.constructed) {
      scanDerForIcpBrasilIds(buffer, child.contentStart, child.contentEnd, result, depth + 1);
    }

    // Caso 3: OCTET STRING encapsulando DER interno (ex.: extnValue da extensão SubjectAltName 2.5.29.17)
    if (child.tag === 0x04 && !child.constructed && child.contentEnd - child.contentStart > 4) {
      const firstInnerTag = buffer[child.contentStart];
      if (firstInnerTag === 0x30) {
        const innerCheck = readAsn1Element(buffer, child.contentStart, child.contentEnd);
        if (innerCheck && innerCheck.nextOffset === child.contentEnd) {
          scanDerForIcpBrasilIds(
            buffer,
            child.contentStart,
            child.contentEnd,
            result,
            depth + 1,
          );
        }
      }
    }
  }
}

export function extractCnpjFromSubjectCn(subjectCn: string | null | undefined): string | null {
  if (!subjectCn) {
    return null;
  }

  // Padrão clássico ICP-Brasil no CN: "RAZAO SOCIAL LTDA:12345678000195" (inclui alfanumérico 2026)
  const colonMatch = subjectCn.match(/:([0-9A-Za-z]{12}[0-9]{2})(?:\b|$)/);
  if (colonMatch?.[1]) {
    const normalized = normalizeCnpjValue(colonMatch[1]);
    if (isValidCnpjShape(normalized)) {
      return normalized;
    }
  }

  // CNPJ formatado no CN: "12.345.678/0001-95" ou alfanumérico "12.ABC.345/0001-95"
  const formattedMatch = subjectCn.match(
    /\b([0-9A-Za-z]{2}\.[0-9A-Za-z]{3}\.[0-9A-Za-z]{3}\/[0-9A-Za-z]{4}-[0-9]{2})\b/,
  );
  if (formattedMatch?.[1]) {
    const normalized = normalizeCnpjValue(formattedMatch[1]);
    if (isValidCnpjShape(normalized)) {
      return normalized;
    }
  }

  // Sequência de 14 dígitos isolada no final do CN
  const trailingDigitsMatch = subjectCn.match(/(?:^|[^0-9])(\d{14})(?:$|[^0-9])/);
  if (trailingDigitsMatch?.[1]) {
    return trailingDigitsMatch[1];
  }

  return null;
}

export function extractCnpjFromCertificateDer(
  der: Buffer,
  subjectCn?: string | null,
): CertificateCnpjExtraction {
  const scanResult = { cnpj: null as string | null, hasCpfOid: false };
  scanDerForIcpBrasilIds(der, 0, der.length, scanResult);

  if (scanResult.cnpj) {
    return {
      cnpj: scanResult.cnpj,
      source: "icp_oid",
      isCpfCertificate: false,
    };
  }

  const cnCnpj = extractCnpjFromSubjectCn(subjectCn);
  if (cnCnpj) {
    return {
      cnpj: cnCnpj,
      source: "cn",
      isCpfCertificate: false,
    };
  }

  return {
    cnpj: null,
    source: null,
    isCpfCertificate: scanResult.hasCpfOid,
  };
}

export function extractCnpjFromCertificatePem(
  certPem: string,
  subjectCn?: string | null,
): CertificateCnpjExtraction {
  const match = certPem.match(PEM_CERT_REGEX);
  if (match?.[1]) {
    const der = Buffer.from(match[1].replace(/\s+/g, ""), "base64");
    if (der.length > 0) {
      return extractCnpjFromCertificateDer(der, subjectCn);
    }
  }

  const cnCnpj = extractCnpjFromSubjectCn(subjectCn);
  return {
    cnpj: cnCnpj,
    source: cnCnpj ? "cn" : null,
    isCpfCertificate: false,
  };
}

export function certificateMatchesIssuerCnpj(
  certificateCnpj: string | null | undefined,
  issuerCnpj: string,
): boolean {
  if (!certificateCnpj) {
    return false;
  }

  const normalizedCert = normalizeCnpjValue(certificateCnpj);
  const normalizedIssuer = normalizeCnpjValue(issuerCnpj);

  return (
    isValidCnpjShape(normalizedCert) &&
    isValidCnpjShape(normalizedIssuer) &&
    normalizedCert === normalizedIssuer
  );
}

export function formatCnpjDisplay(value: string): string {
  const normalized = normalizeCnpjValue(value);
  if (normalized.length !== 14) {
    return value;
  }

  return `${normalized.slice(0, 2)}.${normalized.slice(2, 5)}.${normalized.slice(5, 8)}/${normalized.slice(8, 12)}-${normalized.slice(12, 14)}`;
}

export type CertificateExpiryStatus = "valid" | "expiring_soon" | "expired";

export function resolveCertificateExpiryStatus(
  expiresAt: Date | null | undefined,
  referenceDate: Date = new Date(),
  expiringSoonDays = 30,
): CertificateExpiryStatus | null {
  if (!expiresAt) {
    return null;
  }

  const diffMs = expiresAt.getTime() - referenceDate.getTime();
  if (diffMs < 0) {
    return "expired";
  }

  if (diffMs < expiringSoonDays * 24 * 60 * 60 * 1000) {
    return "expiring_soon";
  }

  return "valid";
}
