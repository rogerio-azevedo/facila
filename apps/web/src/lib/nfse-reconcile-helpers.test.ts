import { describe, expect, it } from "vitest";
import {
  HttpStatusError,
  NetworkError,
  ReceitaRejectionError,
  ServerError,
  TimeoutError,
  TipoAmbiente,
  TooManyRequestsError,
  UnreadableAuthorizedNfseError,
} from "open-nfse";

import { canEmitNfseByStatus } from "@/lib/account-receivable-nfse-eligibility";
import {
  buildPendingEmissionEntry,
  buildPersistFailedPayload,
  classifyEmissionFailure,
  isE2400DpsIdLengthError,
  stripDpsPrefixForE2400,
} from "@/lib/nfse-reconcile-helpers";
import {
  formatServiceInvoiceNumber,
  parseNfseNumberFromAccessKey,
} from "@/lib/parse-nfse-access-key";

describe("nfse-reconcile-helpers", () => {
  it("classifies emission errors properly before and after Sefin transmission", () => {
    const unreadable = new UnreadableAuthorizedNfseError({
      chaveAcesso: "51034032212345678000195000000000000422512000000001",
      idDps: "DPS510340321234567800019500001000000000000042",
      tipoAmbiente: TipoAmbiente.Homologacao,
      versaoAplicativo: "1.6.0",
      dataHoraProcessamento: new Date(),
      cause: new Error("xml truncado"),
    });
    expect(classifyEmissionFailure(unreadable, true)).toBe("authorized_unreadable");

    expect(classifyEmissionFailure(new Error("certificate-not-configured"), false)).toBe(
      "local_pre_send",
    );
    expect(classifyEmissionFailure(new TimeoutError(60_000), true)).toBe("transient");
    expect(classifyEmissionFailure(new NetworkError("ECONNRESET"), true)).toBe("transient");
    expect(classifyEmissionFailure(new ServerError(503, "Service Unavailable"), true)).toBe(
      "transient",
    );
    expect(classifyEmissionFailure(new TooManyRequestsError("429"), true)).toBe("transient");

    const rejection = new ReceitaRejectionError({
      mensagens: [{ codigo: "E0120", descricao: "IM não encontrada" }],
    });
    expect(classifyEmissionFailure(rejection, true)).toBe("permanent_rejection");
  });

  it("detects Sefin E2400 42-digit DPS ID quirk and strips the DPS prefix", () => {
    const e2400 = new HttpStatusError(
      400,
      JSON.stringify({
        erros: [{ Codigo: "E2400", Descricao: "O ID da DPS deve conter 42 números." }],
      }),
    );
    const other400 = new HttpStatusError(400, JSON.stringify({ erros: [{ Codigo: "E0001" }] }));

    expect(isE2400DpsIdLengthError(e2400)).toBe(true);
    expect(isE2400DpsIdLengthError(other400)).toBe(false);

    const idDps = "DPS510340321234567800019500001000000000000042";
    expect(idDps).toHaveLength(45);
    expect(stripDpsPrefixForE2400(idDps)).toBe("510340321234567800019500001000000000000042");
    expect(stripDpsPrefixForE2400("510340321234567800019500001000000000000042")).toBeNull();
  });

  it("builds complete PERSIST_FAILED recovery payload and PendingEmission entry", () => {
    const payload = buildPersistFailedPayload({
      chaveAcesso: "51034032212345678000195000000000000422512000000001",
      xmlNfse: "<NFSe />",
      dpsXml: "<DPS />",
      idDps: "DPS510340321234567800019500001000000000000042",
      nDPS: 42,
      issuerId: "issuer-1",
      issuerServiceProfileId: "profile-1",
      dpsSeries: "1",
      environment: "producao",
    });

    expect(payload).toMatchObject({
      chaveAcesso: "51034032212345678000195000000000000422512000000001",
      xmlNfse: "<NFSe />",
      dpsXml: "<DPS />",
      nDPS: 42,
      environment: "producao",
    });

    const entry = buildPendingEmissionEntry({
      idDps: "DPS510340321234567800019500001000000000000042",
      layout: "nt009",
      emitenteCnpj: "12345678000195",
      serie: "1",
      nDPS: "42",
      xmlAssinado: "<DPS><Signature /></DPS>",
    });

    expect(entry.kind).toBe("emission");
    expect(entry.idDps).toBe("DPS510340321234567800019500001000000000000042");
    expect(entry.layout).toBe("nt009");
    expect(entry.attempts).toBe(1);
    expect(entry.lastError.transient).toBe(true);
  });

  it("parses nNFSe from 50-digit access keys and enforces receivable emission eligibility", () => {
    // 23 chars prefix + 13 digits nNFSe (0000000000123) + 14 chars suffix = 50 digits
    const accessKey = "51034032212345678000195" + "0000000000123" + "25120000000001";
    expect(accessKey).toHaveLength(50);
    expect(parseNfseNumberFromAccessKey(accessKey)).toBe(123);
    expect(
      formatServiceInvoiceNumber({ dpsSeries: "1", dpsNumber: 7, accessKey }),
    ).toBe("1/123");
    expect(parseNfseNumberFromAccessKey("12345")).toBeNull();

    expect(canEmitNfseByStatus("pending", "none")).toBe(true);
    expect(canEmitNfseByStatus("partially_paid", "none")).toBe(true);
    expect(canEmitNfseByStatus("pending", "pending")).toBe(false);
    expect(canEmitNfseByStatus("pending", "authorized")).toBe(false);
    expect(canEmitNfseByStatus("paid", "none")).toBe(false);
  });
});
