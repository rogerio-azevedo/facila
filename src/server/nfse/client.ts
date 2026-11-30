import "server-only";

import { Ambiente, createInMemoryParametrosCache, NfseClient } from "open-nfse";

import type { IssuerDetail } from "@/server/dal/issuers";
import { IssuerCertificateProvider } from "@/server/nfse/certificate-provider";
import { PostgresDpsCounter } from "@/server/nfse/dps-counter";
import { resolveNfseLayout } from "@/server/nfse/layout";
import { postgresRetryStore } from "@/server/nfse/retry-store";

const parametrosCaches = {
  homologacao: createInMemoryParametrosCache(),
  producao: createInMemoryParametrosCache(),
};

export function buildNfseClient(issuer: IssuerDetail): NfseClient {
  const ambiente =
    issuer.environment === "producao" ? Ambiente.Producao : Ambiente.ProducaoRestrita;
  const layout = resolveNfseLayout(issuer.environment);

  return new NfseClient({
    layout,
    ambiente,
    certificado: new IssuerCertificateProvider(issuer.id),
    emitente: {
      cnpj: issuer.cnpj,
      inscricaoMunicipal: issuer.municipalRegistration ?? "",
      codigoMunicipio: issuer.codMunicipioIbge,
    },
    dpsCounter: new PostgresDpsCounter(issuer.id),
    retryStore: postgresRetryStore,
    parametrosCache: parametrosCaches[issuer.environment],
    timeoutMs: 60_000,
  });
}
