import { DOMParser } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";

const C14N_ALGORITHM = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const ENVELOPED_TRANSFORM = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";
const RSA_SHA1_ALGORITHM = "http://www.w3.org/2000/09/xmldsig#rsa-sha1";
const SHA1_DIGEST_ALGORITHM = "http://www.w3.org/2000/09/xmldsig#sha1";

export type SignableNfeTag = "infNFe" | "infEvento" | "infInut";

export function extractCleanCertBase64(certPem: string): string {
  const match =
    /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(certPem);
  const body = match ? match[1]! : certPem;
  return body.replace(/\s+/g, "");
}

/**
 * Aplica assinatura digital XMLDSig Enveloped no padrão oficial SEFAZ NF-e 4.00
 * (C14N 1.0, Enveloped Signature, RSA-SHA1 e SHA-1) imediatamente após a tag assinada.
 */
export function signNfeXml(params: {
  xml: string;
  referenceTag: SignableNfeTag;
  certPem: string;
  keyPem: string;
}): string {
  const cleanCert = extractCleanCertBase64(params.certPem);
  const xpath = `//*[local-name(.)='${params.referenceTag}']`;

  const signer = new SignedXml({
    privateKey: params.keyPem,
    publicCert: params.certPem,
    canonicalizationAlgorithm: C14N_ALGORITHM,
    signatureAlgorithm: RSA_SHA1_ALGORITHM,
    getKeyInfoContent: () =>
      `<X509Data><X509Certificate>${cleanCert}</X509Certificate></X509Data>`,
  });

  signer.addReference({
    xpath,
    transforms: [ENVELOPED_TRANSFORM, C14N_ALGORITHM],
    digestAlgorithm: SHA1_DIGEST_ALGORITHM,
  });

  signer.computeSignature(params.xml, {
    location: {
      reference: xpath,
      action: "after",
    },
  });

  return signer.getSignedXml();
}

/**
 * Valida localmente a assinatura XMLDSig de um XML NF-e / evento / inutilização.
 */
export function verifyNfeXmlSignature(signedXml: string, certPem: string): boolean {
  const doc = new DOMParser().parseFromString(signedXml, "text/xml");
  const signatures = doc.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "Signature",
  );
  const signatureNode = signatures.item(0);
  if (!signatureNode) return false;

  const verifier = new SignedXml({
    publicCert: certPem,
  });
  verifier.loadSignature(signatureNode.toString());
  try {
    return verifier.checkSignature(signedXml);
  } catch {
    return false;
  }
}
