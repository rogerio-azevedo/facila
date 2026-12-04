import Link from "next/link";

import { IssuersFilters } from "@/components/issuers/issuers-filters";
import { IssuersTable } from "@/components/issuers/issuers-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { resolveCertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { formatDate } from "@/lib/format-currency";
import { getEffectiveProxyStatus, ISSUER_PROXY_STATUS_LABELS } from "@/lib/issuer-proxy";
import { parseIssuerListQuery } from "@/schemas/issuers";
import {
  listIssuers,
  listIssuersExpiringCertificates,
  listIssuersProxyAlerts,
} from "@/server/dal/issuers";

type IssuersPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function IssuersPage({ searchParams }: IssuersPageProps) {
  const params = await searchParams;
  const query = parseIssuerListQuery(params);
  const [{ items }, expiringCertificates, proxyAlerts] = await Promise.all([
    listIssuers(query),
    listIssuersExpiringCertificates(30),
    listIssuersProxyAlerts(30),
  ]);

  const rows = items.map((item) => ({
    ...item,
    certificateExpiryStatus: resolveCertificateExpiryStatus(item.certificateExpiresAt),
    effectiveProxyStatus:
      item.certificateMode === "delegated_issuer"
        ? getEffectiveProxyStatus(item.proxyAuthorizationStatus, item.proxyAuthorizationExpiresAt)
        : null,
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Emissores"
        description="Gerencie emissores, certificados digitais A1, procurações eletrônicas de MEIs e perfis fiscais."
        actions={
          <Button asChild>
            <Link href="/issuers/new">Novo emissor</Link>
          </Button>
        }
      />

      {expiringCertificates.length > 0 ? (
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
                  ? ` (impacta ${issuer.delegatedCount} emissor(es) MEI por procuração)`
                  : ""}
              </li>
            ))}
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
    </div>
  );
}
