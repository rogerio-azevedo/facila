import crypto from "node:crypto";

import { describe, expect, it } from "vitest";

import { signNfeXml, verifyNfeXmlSignature } from "./xml-signer";

function generateEphemeralTestCredentials() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  // Certificado PEM sintético apenas para preencher X509Certificate no teste de assinatura;
  // a verificação usa a chave pública correspondente.
  const fakeCertBody = Buffer.from(publicKey).toString("base64");
  const fakeCertPem = `-----BEGIN CERTIFICATE-----\n${fakeCertBody}\n-----END CERTIFICATE-----`;

  return { privateKey, publicKey, fakeCertPem };
}

describe("NF-e XMLDSig Signer", () => {
  it("signs infNFe with Enveloped C14N + RSA-SHA1 and places Signature inside NFe", () => {
    const { privateKey, publicKey, fakeCertPem } = generateEphemeralTestCredentials();

    const unsignedXml =
      `<NFe xmlns="http://www.portalfiscal.inf.br/nfe">` +
      `<infNFe Id="NFe32261212345678000195550010000000011482917368" versao="4.00">` +
      `<ide><cUF>32</cUF><nNF>1</nNF></ide>` +
      `</infNFe>` +
      `</NFe>`;

    const signed = signNfeXml({
      xml: unsignedXml,
      referenceTag: "infNFe",
      certPem: fakeCertPem,
      keyPem: privateKey,
    });

    expect(signed).toContain('URI="#NFe32261212345678000195550010000000011482917368"');
    expect(signed).toContain("http://www.w3.org/2000/09/xmldsig#enveloped-signature");
    expect(signed).toContain("http://www.w3.org/TR/2001/REC-xml-c14n-20010315");
    expect(signed).toContain("http://www.w3.org/2000/09/xmldsig#rsa-sha1");
    expect(signed).toContain("http://www.w3.org/2000/09/xmldsig#sha1");
    expect(signed).toContain("<X509Certificate>");
    expect(signed.endsWith("</Signature></NFe>")).toBe(true);

    expect(verifyNfeXmlSignature(signed, publicKey)).toBe(true);

    // Tamper detection: changing any digit invalidates the signature
    const tampered = signed.replace("<nNF>1</nNF>", "<nNF>2</nNF>");
    expect(verifyNfeXmlSignature(tampered, publicKey)).toBe(false);
  });

  it("signs infEvento referencing ID attribute", () => {
    const { privateKey, publicKey, fakeCertPem } = generateEphemeralTestCredentials();
    const id = "ID1101113226121234567800019555001000000001148291736801";
    const xml =
      `<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">` +
      `<infEvento Id="${id}"><tpEvento>110111</tpEvento></infEvento>` +
      `</evento>`;

    const signed = signNfeXml({
      xml,
      referenceTag: "infEvento",
      certPem: fakeCertPem,
      keyPem: privateKey,
    });

    expect(signed).toContain(`URI="#${id}"`);
    expect(verifyNfeXmlSignature(signed, publicKey)).toBe(true);
  });
});
