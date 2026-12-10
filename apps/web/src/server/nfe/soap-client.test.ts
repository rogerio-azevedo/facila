import crypto from "node:crypto";
import tls from "node:tls";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildSoap12Envelope, loadTrustedCaCertificates } from "@/server/nfe/soap-client";

describe("SEFAZ SOAP client ICP-Brasil CA bundle", () => {
  it("bundles ICP-Brasil root CAs statically alongside Node root certificates", () => {
    const certs = loadTrustedCaCertificates();

    expect(certs.length).toBeGreaterThan(tls.rootCertificates.length + 100);

    const icpSubjects = certs
      .slice(tls.rootCertificates.length)
      .map((pem) => new crypto.X509Certificate(pem).subject);

    expect(
      icpSubjects.some((subject) =>
        subject.includes("Autoridade Certificadora Raiz Brasileira v10"),
      ),
    ).toBe(true);
    expect(
      icpSubjects.some((subject) =>
        subject.includes("Autoridade Certificadora Raiz Brasileira v5"),
      ),
    ).toBe(true);
    expect(
      icpSubjects.some((subject) =>
        subject.includes("Autoridade Certificadora Raiz Brasileira v12"),
      ),
    ).toBe(true);
  });

  it("includes soap12:Header nfeCabecMsg when soapHeader is provided (CadConsultaCadastro4)", () => {
    const withHeader = buildSoap12Envelope(
      "CadConsultaCadastro4",
      `<nfeDadosMsg><ConsCad xmlns="http://www.portalfiscal.inf.br/nfe" versao="2.00"/></nfeDadosMsg>`,
      { cUF: "51", versaoDados: "2.00" },
    );

    expect(withHeader).toContain(
      `<soap12:Header><nfeCabecMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/CadConsultaCadastro4"><cUF>51</cUF><versaoDados>2.00</versaoDados></nfeCabecMsg></soap12:Header>`,
    );
    expect(withHeader).toContain(
      `<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/CadConsultaCadastro4"><nfeDadosMsg><ConsCad`,
    );

    const withoutHeader = buildSoap12Envelope("NFeStatusServico4", `<consStatServ/>`);
    expect(withoutHeader).not.toContain("<soap12:Header>");
  });
});
