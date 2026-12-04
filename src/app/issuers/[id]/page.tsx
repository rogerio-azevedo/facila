import Link from "next/link";
import { notFound } from "next/navigation";

import { toggleIssuerEnvironmentAction } from "@/actions/issuer-environment";
import { IssuerForm } from "@/components/issuers/issuer-form";
import { IssuerMeiLimitCard } from "@/components/issuers/issuer-mei-limit-card";
import { IssuerProxyAuthorizationPanel } from "@/components/issuers/issuer-proxy-authorization-panel";
import { IssuerServiceProfilesSection } from "@/components/issuers/issuer-service-profiles-section";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { resolveCertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { formatCnpj } from "@/lib/format-document";
import { getEffectiveProxyStatus, isProxyExpiringSoon } from "@/lib/issuer-proxy";
import { getPrimaryAddressForIssuer } from "@/server/dal/addresses";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { requireCompanyContext } from "@/server/dal/context";
import { listIssuerServiceProfiles } from "@/server/dal/issuer-service-profiles";
import {
  getIssuerById,
  listDelegatedIssuersByProxyId,
  listIssuerOptions,
  listProxyEligibleIssuers,
} from "@/server/dal/issuers";
import { getIssuerAnnualAuthorizedRevenue } from "@/server/dal/service-invoices";
import { can } from "@/server/policies";

type IssuerDetailPageProps = {
  params: Promise<{ id: string }>;
};

function getDefaultProxyExpirationDateInput(): string {
  const target = new Date();
  target.setUTCFullYear(target.getUTCFullYear() + 2);
  return target.toISOString().slice(0, 10);
}

export default async function IssuerDetailPage({ params }: IssuerDetailPageProps) {
  const { id } = await params;
  const [ctx, issuer] = await Promise.all([requireCompanyContext(), getIssuerById(id)]);

  if (!issuer) {
    notFound();
  }

  const currentYear = new Date().getUTCFullYear();
  const canManageCredentials = can(ctx, "issuers:credentials");
  const certificateExpiryStatus = resolveCertificateExpiryStatus(issuer.certificateExpiresAt);
  const effectiveProxyStatus = getEffectiveProxyStatus(
    issuer.proxyAuthorizationStatus,
    issuer.proxyAuthorizationExpiresAt,
  );
  const proxyExpiringSoon = isProxyExpiringSoon(
    issuer.proxyAuthorizationStatus,
    issuer.proxyAuthorizationExpiresAt,
  );

  const [
    address,
    profiles,
    bankAccounts,
    proxyEligibleIssuers,
    delegatedIssuers,
    allIssuerOptions,
    meiAnnualRevenue,
  ] = await Promise.all([
    getPrimaryAddressForIssuer(id),
    listIssuerServiceProfiles(id),
    listBankAccountOptions(),
    listProxyEligibleIssuers(id),
    listDelegatedIssuersByProxyId(id),
    listIssuerOptions(),
    issuer.taxRegime === "mei"
      ? getIssuerAnnualAuthorizedRevenue(id, currentYear)
      : Promise.resolve(null),
  ]);

  const cloneSourceIssuers = allIssuerOptions
    .filter((option) => option.id !== issuer.id)
    .map((option) => ({
      id: option.id,
      label: option.tradeName || option.legalName,
    }));

  return (
    <div className="space-y-4">
      <PageHeader
        title={issuer.legalName}
        description={`${formatCnpj(issuer.cnpj)} · ${issuer.municipalityName}/${issuer.municipalityUf}`}
        actions={
          <Button variant="outline" asChild>
            <Link href="/issuers">Voltar</Link>
          </Button>
        }
      />

      {meiAnnualRevenue ? (
        <IssuerMeiLimitCard
          year={currentYear}
          authorizedTotal={meiAnnualRevenue.totalAmount}
          invoiceCount={meiAnnualRevenue.invoiceCount}
        />
      ) : null}

      <IssuerProxyAuthorizationPanel
        issuer={{
          id: issuer.id,
          legalName: issuer.legalName,
          tradeName: issuer.tradeName,
          cnpj: issuer.cnpj,
          taxRegime: issuer.taxRegime,
          certificateMode: issuer.certificateMode,
          proxyIssuerId: issuer.proxyIssuerId,
          proxyAuthorizationStatus: issuer.proxyAuthorizationStatus,
          effectiveProxyStatus,
          proxyExpiringSoon,
          proxyAuthorizationGrantedAt:
            issuer.proxyAuthorizationGrantedAt?.toISOString() ?? null,
          proxyAuthorizationAcceptedAt:
            issuer.proxyAuthorizationAcceptedAt?.toISOString() ?? null,
          proxyAuthorizationExpiresAt:
            issuer.proxyAuthorizationExpiresAt?.toISOString() ?? null,
          proxyAuthorizationVerifiedAt:
            issuer.proxyAuthorizationVerifiedAt?.toISOString() ?? null,
          proxyAuthorizationProtocol: issuer.proxyAuthorizationProtocol,
          proxyAuthorizationNotes: issuer.proxyAuthorizationNotes,
          certificateFileName: issuer.certificateFileName,
          certificateUploadedAt: issuer.certificateUploadedAt?.toISOString() ?? null,
          certificateExpiresAt: issuer.certificateExpiresAt?.toISOString() ?? null,
          certificateExpiryStatus,
          certificateSubjectCn: issuer.certificateSubjectCn,
        }}
        defaultExpirationDateInput={getDefaultProxyExpirationDateInput()}
        canManageCredentials={canManageCredentials}
        proxyEligibleIssuers={proxyEligibleIssuers}
        delegatedIssuers={delegatedIssuers}
      />

      <IssuerServiceProfilesSection
        issuerId={issuer.id}
        codMunicipioIbge={issuer.codMunicipioIbge}
        opSimpNac={issuer.opSimpNac as "1" | "2" | "3"}
        profiles={profiles}
        cloneSourceIssuers={cloneSourceIssuers}
        showSimplesFields={issuer.opSimpNac !== "1"}
        requirePTotTribSn={issuer.opSimpNac === "3"}
      />

      <IssuerForm
        mode="edit"
        issuerId={issuer.id}
        bankAccountOptions={bankAccounts.map((b) => ({
          id: b.id,
          label: b.bankCode ? `${b.name} (${b.bankCode})` : b.name,
        }))}
        initialIssuer={{
          legalName: issuer.legalName,
          tradeName: issuer.tradeName ?? "",
          cnpj: issuer.cnpj,
          municipalRegistration: issuer.municipalRegistration ?? "",
          stateRegistration: issuer.stateRegistration ?? "",
          codMunicipioIbge: issuer.codMunicipioIbge,
          municipalityLabel: `${issuer.municipalityName}/${issuer.municipalityUf}`,
          email: issuer.email ?? "",
          phone: issuer.phone ?? "",
          opSimpNac: issuer.opSimpNac as "1" | "2" | "3",
          taxRegime: issuer.taxRegime,
          pisCofinsRegime: issuer.pisCofinsRegime,
          ibsCbsRegime: issuer.ibsCbsRegime,
          regApTribSn: (issuer.regApTribSn as "1" | "2" | "3" | "") ?? "",
          regEspTrib: issuer.regEspTrib as "0" | "1" | "2" | "3" | "4" | "5" | "6",
          incentivadorCultural: issuer.incentivadorCultural,
          dpsSeries: issuer.dpsSeries,
          nextDpsNumber: String(issuer.nextDpsNumber),
          environment: issuer.environment,
          certificateMode: issuer.certificateMode,
          proxyIssuerId: issuer.proxyIssuerId ?? "",
          defaultBankAccountId: issuer.defaultBankAccountId ?? "",
          status: issuer.status,
          isDefault: issuer.isDefault,
        }}
        initialAddress={{
          street: address?.street ?? "",
          number: address?.number ?? "",
          complement: address?.complement ?? "",
          neighborhood: address?.neighborhood ?? "",
          city: address?.city ?? "",
          state: address?.state ?? "",
          postalCode: address?.postalCode ?? "",
          codMunicipioIbge: address?.codMunicipioIbge ?? "",
          latitude: address?.latitude ?? undefined,
          longitude: address?.longitude ?? undefined,
        }}
      />

      <form action={toggleIssuerEnvironmentAction.bind(null, issuer.id)}>
        <Button type="submit" variant="outline">
          Alternar para {issuer.environment === "homologacao" ? "produção" : "homologação"}
        </Button>
      </form>
    </div>
  );
}
