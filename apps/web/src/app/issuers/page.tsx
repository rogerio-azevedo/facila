import Link from "next/link";

import { IssuersFilters } from "@/components/issuers/issuers-filters";
import { IssuersTable } from "@/components/issuers/issuers-table";
import { ProxyCertificatesSection } from "@/components/issuers/proxy-certificates-section";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { resolveCertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { formatDate } from "@/lib/format-currency";
import { getEffectiveProxyStatus, ISSUER_PROXY_STATUS_LABELS } from "@/lib/issuer-proxy";
import { parseIssuerListQuery } from "@/schemas/issuers";
import {
  countDelegatedIssuersByProxyCertificateIds,
  listIssuers,
  listIssuersExpiringCertificates,
  listIssuersProxyAlerts,
} from "@/server/dal/issuers";
import {
  listExpiringProxyCertificates,
  listProxyCertificates,
} from "@/server/dal/proxy-certificates";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type IssuersPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function IssuersPage({ searchParams }: IssuersPageProps) {
  const ctx = await requireCompanyPagePermission("issuers:read");
  const params = await searchParams;
  const query = parseIssuerListQuery(params);
  const [
    { items },
    expiringCertificates,
    proxyAlerts,
    proxyCertificates,
    expiringProxyCertificates,
  ] = await Promise.all([
    listIssuers(query),
    listIssuersExpiringCertificates(30),
    listIssuersProxyAlerts(30),
    listProxyCertificates(),
    listExpiringProxyCertificates(30),
  ]);

  const delegatedCountsByCertId = await countDelegatedIssuersByProxyCertificateIds(
    proxyCertificates.map((cert) => cert.id),
  );
  const proxyCertById = new Map(proxyCertificates.map((cert) => [cert.id, cert] as const));

  const rows = items.map((item) => {
    const linkedCert = item.proxyCertificateId
      ? proxyCertById.get(item.proxyCertificateId)
      : undefined;

    return {
      ...item,
      proxyIssuerName: linkedCert
        ? `${linkedCert.label} (${linkedCert.holderType === "cpf" ? "e-CPF" : "e-CNPJ"})`
        : item.proxyIssuerName,
      certificateExpiryStatus: resolveCertificateExpiryStatus(item.certificateExpiresAt),
      effectiveProxyStatus:
        item.certificateMode === "delegated_issuer"
          ? getEffectiveProxyStatus(item.proxyAuthorizationStatus, item.proxyAuthorizationExpiresAt)
          : null,
    };
  });

  const proxyCertificateCards = proxyCertificates.map((cert) => ({
    id: cert.id,
    label: cert.label,
    holderType: cert.holderType,
    holderDocument: cert.holderDocument,
    holderName: cert.holderName,
    certificateFileName: cert.certificateFileName,
    certificateUploadedAt: cert.certificateUploadedAt.toISOString(),
    certificateExpiresAt: cert.certificateExpiresAt.toISOString(),
    certificateExpiryStatus: resolveCertificateExpiryStatus(cert.certificateExpiresAt),
    certificateSubjectCn: cert.certificateSubjectCn,
    status: cert.status,
    delegatedCount: delegatedCountsByCertId.get(cert.id) ?? 0,
  }));

  const hasExpiringAny = expiringCertificates.length > 0 || expiringProxyCertificates.length > 0;
  const canManageCredentials = can(ctx, "issuers:credentials");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Emissores"
        description="Gerencie emissores, certificados digitais A1, procurações eletrônicas (e-CPF / e-CNPJ) e perfis fiscais."
        actions={
          <Button asChild>
            <Link href="/issuers/new">Novo emissor</Link>
          </Button>
        }
      />

      {hasExpiringAny ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">Certificados A1 expirando ou expirados (em até 30 dias)</p>
          <ul className="mt-2 space-y-1">
            {expiringCertificates.map((issuer) => (
              <li key={issuer.id}>
                <Link href={`/issuers/${issuer.id}`} className="font-medium underline">
                  {issuer.legalName}
                </Link>
                {issuer.certificateExpiresAt
                  ? ` — validade ${formatDate(issuer.certificateExpiresAt)}`
                  : ""}
                {issuer.delegatedCount > 0
                  ? ` (impacta ${issuer.delegatedCount} emissor(es) por procuração)`
                  : ""}
              </li>
            ))}
            {expiringProxyCertificates.map((cert) => {
              const impacted = delegatedCountsByCertId.get(cert.id) ?? 0;
              return (
                <li key={cert.id}>
                  <a href="#procuradores" className="font-medium underline">
                    {cert.label} ({cert.holderType === "cpf" ? "e-CPF" : "e-CNPJ"})
                  </a>
                  {` — validade ${formatDate(cert.certificateExpiresAt)}`}
                  {impacted > 0 ? ` (impacta ${impacted} emissor(es) por procuração)` : ""}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {proxyAlerts.length > 0 ? (
        <div className="rounded-lg border border-blue-300 bg-blue-50 p-4 text-sm text-blue-950">
          <p className="font-medium">Procurações eletrônicas RFB com pendência ou vencendo em breve</p>
          <ul className="mt-2 space-y-1">
            {proxyAlerts.map((issuer) => {
              const effectiveStatus = getEffectiveProxyStatus(
                issuer.proxyAuthorizationStatus,
                issuer.proxyAuthorizationExpiresAt,
              );
              return (
                <li key={issuer.id}>
                  <Link href={`/issuers/${issuer.id}`} className="font-medium underline">
                    {issuer.legalName}
                  </Link>{" "}
                  — {ISSUER_PROXY_STATUS_LABELS[effectiveStatus]}
                  {issuer.proxyAuthorizationExpiresAt
                    ? ` (validade ${formatDate(issuer.proxyAuthorizationExpiresAt)})`
                    : ""}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <IssuersFilters
        key={`${query.q}-${query.taxRegime}-${query.certificateMode}-${query.proxyStatus}`}
        query={query}
      />
      <IssuersTable rows={rows} />
      <ProxyCertificatesSection
        certificates={proxyCertificateCards}
        canManageCredentials={canManageCredentials}
      />
    </div>
  );
}
