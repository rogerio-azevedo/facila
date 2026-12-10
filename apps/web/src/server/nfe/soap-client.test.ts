import crypto from "node:crypto";
import tls from "node:tls";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadTrustedCaCertificates } from "@/server/nfe/soap-client";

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
});
