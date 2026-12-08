import "server-only";

import {
  Ambiente,
  createInMemoryParametrosCache,
  NfseClient,
  type CertificateProvider,
  type RetryStore,
} from "open-nfse";

import type { IssuerDetail } from "@/server/dal/issuers";
import { IssuerCertificateProvider } from "@/server/nfse/certificate-provider";
import { PostgresDpsCounter } from "@/server/nfse/dps-counter";
import { resolveNfseLayout } from "@/server/nfse/layout";
import { PostgresRetryStore } from "@/server/nfse/retry-store";

const parametrosCaches = {
  homologacao: createInMemoryParametrosCache(),
  producao: createInMemoryParametrosCache(),
};

export type BuildNfseClientIssuer = Pick<
  IssuerDetail,
  "id" | "companyId" | "cnpj" | "municipalRegistration" | "codMunicipioIbge" | "environment"
>;

export function buildNfseClient(
  issuer: BuildNfseClientIssuer,
  options?: {
    /** Emissor detentor do certificado A1 (em modo procuração, é o emissor procurador). */
    signingIssuer?: BuildNfseClientIssuer;
    /** Provider já resolvido (emissor próprio, emissor procurador ou certificado procurador e-CPF/e-CNPJ). */
    certificateProvider?: CertificateProvider;
    serviceInvoiceId?: string;
    internal?: boolean;
    retryStore?: RetryStore;
  },
): NfseClient {
  const ambiente =
    issuer.environment === "producao" ? Ambiente.Producao : Ambiente.ProducaoRestrita;
  const layout = resolveNfseLayout(issuer.environment);
  const certOwner = options?.signingIssuer ?? issuer;
  const certificateProvider =
    options?.certificateProvider ??
    new IssuerCertificateProvider(
      certOwner.id,
      options?.internal ? { companyId: certOwner.companyId } : undefined,
    );

  const retryStore =
    options?.retryStore ??
    new PostgresRetryStore({
      companyId: issuer.companyId,
      issuerId: issuer.id,
      environment: issuer.environment,
      serviceInvoiceId: options?.serviceInvoiceId ?? null,
    });

  return new NfseClient({
    layout,
    ambiente,
    certificado: certificateProvider,
    emitente: {
      cnpj: issuer.cnpj,
      inscricaoMunicipal: issuer.municipalRegistration ?? "",
      codigoMunicipio: issuer.codMunicipioIbge,
    },
    dpsCounter: new PostgresDpsCounter(issuer.id),
    retryStore,
    parametrosCache: parametrosCaches[issuer.environment],
    timeoutMs: 60_000,
  });
}
