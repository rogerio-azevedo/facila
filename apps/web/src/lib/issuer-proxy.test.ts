import { describe, expect, it } from "vitest";

import {
  buildMeiProxyWhatsappInstructions,
  computeMeiAnnualLimitUsage,
  decodeProxyTargetValue,
  encodeProxyTargetValue,
  enrichDelegatedSefinError,
  getEffectiveProxyStatus,
  getLinkedProxyCertificateUnavailabilityReason,
  getLinkedProxyUnavailabilityReason,
  isProxyExpiringSoon,
  validateDelegatedIssuerReadiness,
} from "@/lib/issuer-proxy";

describe("issuer-proxy", () => {
  const now = new Date("2026-12-04T12:00:00.000Z");
  const nextYear = new Date("2027-12-04T12:00:00.000Z");
  const lastWeek = new Date("2026-11-27T12:00:00.000Z");

  const validProxy = {
    id: "proxy-salao",
    companyId: "company-1",
    legalName: "Salão Escovato LTDA",
    status: "active" as const,
    certificateMode: "own_a1" as const,
    certificateFileKey: "certificates/company-1/proxy-salao.pfx.enc",
    certificatePasswordCiphertext: "iv:tag:ct",
    certificateExpiresAt: nextYear,
  };

  const validMei = {
    id: "mei-cabeleireiro",
    companyId: "company-1",
    certificateMode: "delegated_issuer" as const,
    proxyIssuerId: "proxy-salao",
    proxyAuthorizationStatus: "active" as const,
    proxyAuthorizationExpiresAt: nextYear,
  };

  it("approves a valid delegated MEI issuer linked to an active A1 proxy", () => {
    const res = validateDelegatedIssuerReadiness({
      issuer: validMei,
      proxyIssuer: validProxy,
      referenceDate: now,
    });

    expect(res).toEqual({ ok: true });
  });

  it("blocks self-reference, cross-company, chained proxy, and missing/expired proxy A1", () => {
    expect(
      validateDelegatedIssuerReadiness({
        issuer: { ...validMei, id: "proxy-salao" },
        proxyIssuer: validProxy,
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-self-reference" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: validMei,
        proxyIssuer: { ...validProxy, companyId: "other-company" },
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-cross-company" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: validMei,
        proxyIssuer: { ...validProxy, certificateMode: "delegated_issuer" },
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-chain-not-allowed" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: validMei,
        proxyIssuer: { ...validProxy, certificateFileKey: null },
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-certificate-not-configured" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: validMei,
        proxyIssuer: { ...validProxy, certificateExpiresAt: lastWeek },
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-certificate-expired" });
  });

  it("blocks delegated emission when proxy authorization is pending, expired, or revoked", () => {
    expect(
      validateDelegatedIssuerReadiness({
        issuer: { ...validMei, proxyAuthorizationStatus: "pending_grant" },
        proxyIssuer: validProxy,
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-pending-grant" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: { ...validMei, proxyAuthorizationStatus: "pending_acceptance" },
        proxyIssuer: validProxy,
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-pending-acceptance" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: { ...validMei, proxyAuthorizationExpiresAt: lastWeek },
        proxyIssuer: validProxy,
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-expired" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: { ...validMei, proxyAuthorizationStatus: "revoked" },
        proxyIssuer: validProxy,
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-revoked" });
  });

  it("computes effective proxy status and expiring-soon window accurately", () => {
    expect(getEffectiveProxyStatus("active", lastWeek, now)).toBe("expired");
    expect(getEffectiveProxyStatus("active", nextYear, now)).toBe("active");
    expect(isProxyExpiringSoon("active", new Date("2026-12-20T12:00:00.000Z"), now, 30)).toBe(
      true,
    );
    expect(isProxyExpiringSoon("active", nextYear, now, 30)).toBe(false);
    expect(isProxyExpiringSoon("active", lastWeek, now, 30)).toBe(false);
  });

  it("formats WhatsApp proxy grant instructions with profile switch and code 00233", () => {
    const text = buildMeiProxyWhatsappInstructions({
      meiLegalName: "Maria Silva MEI",
      meiCnpj: "12345678000195",
      proxyLegalName: "Salão Escovato LTDA",
      proxyCnpj: "98765432000110",
    });

    expect(text).toContain("servicos.receitafederal.gov.br");
    expect(text).toContain("12.345.678/0001-95");
    expect(text).toContain("98.765.432/0001-10");
    expect(text).toContain("00233");
    expect(text).toContain("Salão Escovato LTDA");
  });

  it("calculates MEI annual revenue limit thresholds (ok, warning, exceeded)", () => {
    expect(computeMeiAnnualLimitUsage(40_500)).toMatchObject({
      total: 40_500,
      limit: 81_000,
      remaining: 40_500,
      percent: 50,
      level: "ok",
    });

    expect(computeMeiAnnualLimitUsage(65_000)).toMatchObject({
      level: "warning",
    });

    expect(computeMeiAnnualLimitUsage(82_000)).toMatchObject({
      remaining: 0,
      level: "exceeded",
    });
  });

  it("enriches Sefin signature/authorization errors only for delegated emissions", () => {
    const raw = "[E0717] Assinatura digital inválida para o emitente da DPS";
    const enrichedProd = enrichDelegatedSefinError(raw, {
      isDelegated: true,
      proxyLegalName: "Salão Escovato",
      environment: "producao",
    });
    expect(enrichedProd).toContain("00233");
    expect(enrichedProd).toContain("Salão Escovato");
    expect(enrichedProd).toContain("Recebidas");

    const enrichedHomolog = enrichDelegatedSefinError(raw, {
      isDelegated: true,
      proxyLegalName: "Salão Escovato",
      environment: "homologacao",
    });
    expect(enrichedHomolog).toContain("Homologação");

    expect(
      enrichDelegatedSefinError(raw, {
        isDelegated: false,
        proxyLegalName: "Salão Escovato",
      }),
    ).toBe(raw);

    expect(
      enrichDelegatedSefinError("[E0120] Inscrição municipal não encontrada", {
        isDelegated: true,
        proxyLegalName: "Salão Escovato",
      }),
    ).toBe("[E0120] Inscrição municipal não encontrada");
  });

  it("reports unavailability reason for a linked proxy issuer", () => {
    expect(
      getLinkedProxyUnavailabilityReason({
        status: "inactive",
        certificateMode: "own_a1",
        hasCertificate: true,
        certificateExpiryStatus: "valid",
      }),
    ).toBe("está inativo");

    expect(
      getLinkedProxyUnavailabilityReason({
        status: "active",
        certificateMode: "delegated_issuer",
        hasCertificate: true,
        certificateExpiryStatus: "valid",
      }),
    ).toBe("não está configurado com certificado digital A1 próprio");

    expect(
      getLinkedProxyUnavailabilityReason({
        status: "active",
        certificateMode: "own_a1",
        hasCertificate: false,
        certificateExpiryStatus: null,
      }),
    ).toBe("está sem certificado digital A1 configurado");

    expect(
      getLinkedProxyUnavailabilityReason({
        status: "active",
        certificateMode: "own_a1",
        hasCertificate: true,
        certificateExpiryStatus: "expired",
      }),
    ).toBe("está com o certificado digital A1 expirado");

    expect(
      getLinkedProxyUnavailabilityReason({
        status: "active",
        certificateMode: "own_a1",
        hasCertificate: true,
        certificateExpiryStatus: "valid",
      }),
    ).toBeNull();
  });

  it("validates delegated emission using an e-CPF proxy certificate", () => {
    const validAccountantCert = {
      id: "cert-graciela",
      companyId: "company-1",
      label: "Graciela Contadora (e-CPF)",
      holderType: "cpf" as const,
      holderDocument: "12345678901",
      status: "active" as const,
      certificateFileKey: "certificates/company-1/proxies/cert-graciela/ecpf.pfx.enc",
      certificatePasswordCiphertext: "iv:tag:ct",
      certificateExpiresAt: nextYear,
    };

    const clientIssuer = {
      id: "pj-cliente",
      companyId: "company-1",
      certificateMode: "delegated_issuer" as const,
      proxyIssuerId: null,
      proxyCertificateId: "cert-graciela",
      proxyAuthorizationStatus: "active" as const,
      proxyAuthorizationExpiresAt: nextYear,
    };

    expect(
      validateDelegatedIssuerReadiness({
        issuer: clientIssuer,
        proxyCertificate: validAccountantCert,
        referenceDate: now,
      }),
    ).toEqual({ ok: true });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: clientIssuer,
        proxyCertificate: { ...validAccountantCert, status: "inactive" },
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-certificate-inactive" });

    expect(
      validateDelegatedIssuerReadiness({
        issuer: clientIssuer,
        proxyCertificate: { ...validAccountantCert, certificateExpiresAt: lastWeek },
        referenceDate: now,
      }),
    ).toMatchObject({ ok: false, code: "proxy-certificate-expired" });

    expect(
      getLinkedProxyCertificateUnavailabilityReason({
        status: "inactive",
        certificateExpiryStatus: "valid",
      }),
    ).toBe("está inativo");

    expect(
      decodeProxyTargetValue(encodeProxyTargetValue("certificate", "cert-graciela")),
    ).toEqual({ kind: "certificate", id: "cert-graciela" });
  });

  it("formats WhatsApp proxy instructions for e-CPF accountant and non-MEI PJ", () => {
    const text = buildMeiProxyWhatsappInstructions({
      meiLegalName: "Clinica Exemplo LTDA",
      meiCnpj: "12345678000195",
      proxyLegalName: "Graciela Contadora",
      proxyCnpj: "12345678901",
      proxyHolderType: "cpf",
      issuerTaxRegime: "simples_nacional",
    });

    expect(text).toContain("CNPJ da sua empresa");
    expect(text).toContain("CPF do procurador: *123.456.789-01*");
    expect(text).toContain("00233");
  });
});
