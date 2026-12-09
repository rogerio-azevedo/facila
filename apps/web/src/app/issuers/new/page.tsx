import Link from "next/link";

import { IssuerForm } from "@/components/issuers/issuer-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { resolveCertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { encodeProxyTargetValue, type ProxyTargetOption } from "@/lib/issuer-proxy";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { hasDefaultIssuer, listProxyEligibleIssuers } from "@/server/dal/issuers";
import { listActiveProxyCertificateOptions } from "@/server/dal/proxy-certificates";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function NewIssuerPage() {
  await requireCompanyPagePermission("issuers:manage");
  const [hasDefault, bankAccounts, proxyEligibleIssuers, proxyCertificateOptions] =
    await Promise.all([
      hasDefaultIssuer(),
      listBankAccountOptions(),
      listProxyEligibleIssuers(),
      listActiveProxyCertificateOptions(),
    ]);

  const proxyTargets: ProxyTargetOption[] = [
    ...proxyEligibleIssuers.map((item) => ({
      kind: "issuer" as const,
      id: item.id,
      value: encodeProxyTargetValue("issuer", item.id),
      label: item.tradeName || item.legalName,
      holderType: "cnpj" as const,
      document: item.cnpj,
      certificateExpiresAt: item.certificateExpiresAt?.toISOString() ?? null,
      certificateExpiryStatus: resolveCertificateExpiryStatus(item.certificateExpiresAt),
    })),
    ...proxyCertificateOptions.map((cert) => ({
      kind: "certificate" as const,
      id: cert.id,
      value: encodeProxyTargetValue("certificate", cert.id),
      label: cert.label,
      holderType: cert.holderType,
      document: cert.holderDocument,
      certificateExpiresAt: cert.certificateExpiresAt.toISOString(),
      certificateExpiryStatus: resolveCertificateExpiryStatus(cert.certificateExpiresAt),
    })),
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo emissor"
        description="Cadastre a pessoa jurídica emitente de NFS-e (certificado A1 próprio ou por procuração eletrônica RFB)."
        actions={
          <Button variant="outline" asChild>
            <Link href="/issuers">Voltar</Link>
          </Button>
        }
      />
      <IssuerForm
        mode="create"
        bankAccountOptions={bankAccounts.map((b) => ({
          id: b.id,
          label: b.bankCode ? `${b.name} (${b.bankCode})` : b.name,
        }))}
        proxyTargets={proxyTargets}
        initialIssuer={{ isDefault: !hasDefault }}
      />
    </div>
  );
}
