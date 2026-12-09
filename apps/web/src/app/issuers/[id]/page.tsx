import Link from "next/link";
import { notFound } from "next/navigation";

import { toggleIssuerEnvironmentAction } from "@/actions/issuer-environment";
import { IssuerForm } from "@/components/issuers/issuer-form";
import { IssuerMeiLimitCard } from "@/components/issuers/issuer-mei-limit-card";
import { IssuerNfeSettingsSection } from "@/components/issuers/issuer-nfe-settings-section";
import { IssuerProxyAuthorizationPanel } from "@/components/issuers/issuer-proxy-authorization-panel";
import { IssuerServiceProfilesSection } from "@/components/issuers/issuer-service-profiles-section";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { resolveCertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { formatCnpj } from "@/lib/format-document";
import {
  encodeProxyTargetValue,
  getEffectiveProxyStatus,
  isProxyExpiringSoon,
  type ProxyTargetOption,
} from "@/lib/issuer-proxy";
import { getPrimaryAddressForIssuer } from "@/server/dal/addresses";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { getFiscalNumberSequence } from "@/server/dal/fiscal-number-sequences";
import { getIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { listIssuerServiceProfiles } from "@/server/dal/issuer-service-profiles";
import {
  getIssuerById,
  getLinkedProxyIssuerSummary,
  listDelegatedIssuersByProxyId,
  listIssuerOptions,
  listProxyEligibleIssuers,
} from "@/server/dal/issuers";
import {
  getProxyCertificateSummary,
  listActiveProxyCertificateOptions,
} from "@/server/dal/proxy-certificates";
import { getIssuerAnnualAuthorizedRevenue } from "@/server/dal/service-invoices";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type IssuerDetailPageProps = {
  params: Promise<{ id: string }>;
};

function getDefaultProxyExpirationDateInput(): string {
  const target = new Date();
  target.setUTCFullYear(target.getUTCFullYear() + 2);
  return target.toISOString().slice(0, 10);
}

export default async function IssuerDetailPage({ params }: IssuerDetailPageProps) {
  const ctx = await requireCompanyPagePermission("issuers:read");
  const { id } = await params;
  const issuer = await getIssuerById(id);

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
    activeProxyCertificates,
    linkedProxyIssuer,
    linkedProxyCertificate,
    delegatedIssuers,
    allIssuerOptions,
    meiAnnualRevenue,
    nfeSettings,
  ] = await Promise.all([
    getPrimaryAddressForIssuer(id),
    listIssuerServiceProfiles(id),
    listBankAccountOptions(),
    listProxyEligibleIssuers(id),
    listActiveProxyCertificateOptions(),
    issuer.proxyIssuerId ? getLinkedProxyIssuerSummary(issuer.proxyIssuerId) : Promise.resolve(null),
    issuer.proxyCertificateId
      ? getProxyCertificateSummary(issuer.proxyCertificateId)
      : Promise.resolve(null),
    listDelegatedIssuersByProxyId(id),
    listIssuerOptions(),
    issuer.taxRegime === "mei"
      ? getIssuerAnnualAuthorizedRevenue(id, currentYear)
      : Promise.resolve(null),
    getIssuerNfeSettings(id),
  ]);

  const nfeEnv = nfeSettings?.nfeEnvironment ?? "homologacao";
  const nfeSeries = nfeSettings?.defaultSeries ?? 1;
  const nfeSequence = await getFiscalNumberSequence({
    issuerId: id,
    environment: nfeEnv,
    model: "55",
    series: nfeSeries,
  });
  const defaultCrt = issuer.taxRegime === "mei" ? 4 : issuer.opSimpNac === "1" ? 3 : 1;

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
    ...activeProxyCertificates.map((cert) => ({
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

  const serializedLinkedProxyIssuer = linkedProxyIssuer
    ? {
        id: linkedProxyIssuer.id,
        legalName: linkedProxyIssuer.legalName,
        tradeName: linkedProxyIssuer.tradeName,
        cnpj: linkedProxyIssuer.cnpj,
        status: linkedProxyIssuer.status,
        certificateMode: linkedProxyIssuer.certificateMode,
        hasCertificate: linkedProxyIssuer.hasCertificate,
        certificateExpiresAt: linkedProxyIssuer.certificateExpiresAt?.toISOString() ?? null,
        certificateExpiryStatus: resolveCertificateExpiryStatus(
          linkedProxyIssuer.certificateExpiresAt,
        ),
      }
    : null;

  const serializedLinkedProxyCertificate = linkedProxyCertificate
    ? {
        id: linkedProxyCertificate.id,
        label: linkedProxyCertificate.label,
        holderType: linkedProxyCertificate.holderType,
        holderDocument: linkedProxyCertificate.holderDocument,
        status: linkedProxyCertificate.status,
        certificateExpiresAt: linkedProxyCertificate.certificateExpiresAt.toISOString(),
        certificateExpiryStatus: resolveCertificateExpiryStatus(
          linkedProxyCertificate.certificateExpiresAt,
        ),
      }
    : null;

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
          proxyCertificateId: issuer.proxyCertificateId,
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
          hasOwnCertificate: Boolean(
            issuer.certificateFileKey && issuer.certificatePasswordCiphertext,
          ),
          certificateUploadedAt: issuer.certificateUploadedAt?.toISOString() ?? null,
          certificateExpiresAt: issuer.certificateExpiresAt?.toISOString() ?? null,
          certificateExpiryStatus,
          certificateSubjectCn: issuer.certificateSubjectCn,
        }}
        defaultExpirationDateInput={getDefaultProxyExpirationDateInput()}
        canManageCredentials={canManageCredentials}
        proxyTargets={proxyTargets}
        linkedProxyIssuer={serializedLinkedProxyIssuer}
        linkedProxyCertificate={serializedLinkedProxyCertificate}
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

      <IssuerNfeSettingsSection
        issuerId={issuer.id}
        municipalityUf={issuer.municipalityUf}
        hasStateRegistration={Boolean(issuer.stateRegistration?.replace(/\D/g, ""))}
        hasCertificate={Boolean(
          (issuer.certificateMode === "own_a1" &&
            issuer.certificateFileKey &&
            issuer.certificatePasswordCiphertext) ||
            (issuer.certificateMode === "delegated_issuer" &&
              (issuer.proxyIssuerId || issuer.proxyCertificateId)),
        )}
        initialSettings={{
          enabled: nfeSettings?.enabled ?? false,
          crt: nfeSettings?.crt ?? defaultCrt,
          nfeEnvironment: nfeEnv,
          defaultSeries: nfeSeries,
          nextNumber: (nfeSequence?.currentNumber ?? 0) + 1,
          defaultNatOp: nfeSettings?.defaultNatOp ?? "Venda de mercadoria",
          defaultCsosn: nfeSettings?.defaultCsosn ?? "102",
          defaultIcmsCst: nfeSettings?.defaultIcmsCst ?? "00",
          defaultOrigin: nfeSettings?.defaultOrigin ?? 0,
          pCredSn: Number(nfeSettings?.pCredSn ?? 0),
          defaultPisCst: nfeSettings?.defaultPisCst ?? "49",
          defaultCofinsCst: nfeSettings?.defaultCofinsCst ?? "49",
          respTecCnpj: nfeSettings?.respTecCnpj ?? "",
          respTecContact: nfeSettings?.respTecContact ?? "",
          respTecEmail: nfeSettings?.respTecEmail ?? "",
          respTecPhone: nfeSettings?.respTecPhone ?? "",
          ieCheckStatus: nfeSettings?.ieCheckStatus ?? null,
          ieCheckMessage: nfeSettings?.ieCheckMessage ?? null,
          ieCheckedAt: nfeSettings?.ieCheckedAt?.toISOString() ?? null,
        }}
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
          proxyCertificateId: issuer.proxyCertificateId ?? "",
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
