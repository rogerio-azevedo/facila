import forge from "node-forge";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

import { applyPadesSignatureToPdfBuffer } from "@/server/contracts/pades-signer";

function createTestP12Buffer(password: string): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 365 * 86_400_000);

  const attrs = [
    { name: "commonName", value: "FACILA ERP TESTE:12345678000199" },
    { name: "countryName", value: "BR" },
    { name: "organizationName", value: "Facila Tecnologia Ltda" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, {
    algorithm: "3des",
  });
  const der = forge.asn1.toDer(p12Asn1).getBytes();
  return Buffer.from(der, "binary");
}

describe("pades-signer (ICP-Brasil A1 / ETSI.CAdES.detached)", () => {
  it("aplica assinatura criptográfica PAdES válida em um PDF gerado com pdf-lib", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    page.drawText("Contrato de Teste PAdES - Facila ERP", { x: 50, y: 780, size: 14 });
    const rawPdf = Buffer.from(await doc.save());

    const password = "test-p12-password";
    const pfxBuffer = createTestP12Buffer(password);

    const { signedPdfBuffer, signedAt } = await applyPadesSignatureToPdfBuffer({
      pdfBuffer: rawPdf,
      pfxBuffer,
      password,
      signerName: "FACILA ERP TESTE:12345678000199",
      reason: "Selo de integridade Facila ERP",
      location: "Sao Paulo, SP - Brasil",
      contactInfo: "assinaturas@facila.app",
    });

    expect(signedAt).toBeInstanceOf(Date);
    expect(signedPdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(signedPdfBuffer.length).toBeGreaterThan(rawPdf.length);

    const pdfLatin1 = signedPdfBuffer.toString("latin1");
    expect(pdfLatin1).toContain("/SubFilter /ETSI.CAdES.detached");
    expect(pdfLatin1).toContain("/ByteRange [");
    expect(pdfLatin1).toContain("/Type /Sig");
    expect(pdfLatin1).toContain("Selo de integridade Facila ERP");
  });
});
