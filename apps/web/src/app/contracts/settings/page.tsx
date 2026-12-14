import Link from "next/link";

import { ContractSettingsForm } from "@/components/contracts/contract-settings-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getPlatformCertificateStatus } from "@/server/contracts/pades-signer";
import { listSignatureProvidersStatus } from "@/server/contracts/signature-provider";
import { getTsaConfigurationStatus } from "@/server/contracts/tsa-rfc3161";
import { getCompanyContractSettings } from "@/server/dal/company-contract-settings";
import { listIssuers } from "@/server/dal/issuers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function ContractSettingsPage() {
  await requireCompanyPagePermission("contract-settings:manage");

  const [settings, issuersResult] = await Promise.all([
    getCompanyContractSettings(),
    listIssuers({ q: "", page: 1, pageSize: 50 }),
  ]);

  const platformCertStatus = getPlatformCertificateStatus();
  const tsaStatus = getTsaConfigurationStatus();
  const providers = listSignatureProvidersStatus();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Configurações de Contratos"
        description="Defina representante legal, foro padrão, numeração e regras de assinatura digital."
        actions={
          <Button variant="outline" asChild>
            <Link href="/contracts">Voltar</Link>
          </Button>
        }
      />

      <ContractSettingsForm
        platformCertStatus={platformCertStatus}
        tsaStatus={tsaStatus}
        providers={providers}
        initial={{
          codePrefix: settings.codePrefix,
          defaultForumCity: settings.defaultForumCity ?? "",
          defaultForumState: settings.defaultForumState ?? "",
          legalRepName: settings.legalRepName ?? "",
          legalRepCpf: settings.legalRepCpf ?? "",
          legalRepRole: settings.legalRepRole ?? "",
          legalRepEmail: settings.legalRepEmail ?? "",
          defaultPadesIssuerId: settings.defaultPadesIssuerId ?? "",
          sealWithPlatformCertificate: settings.sealWithPlatformCertificate,
          autoActivateContractOnSign: settings.autoActivateContractOnSign,
          defaultExpirationDays: settings.defaultExpirationDays,
        }}
        issuers={issuersResult.items.map((i) => ({
          id: i.id,
          label: `${i.tradeName || i.legalName} (${i.cnpj})`,
          hasCertificate: Boolean(i.certificateUploadedAt),
        }))}
      />
    </div>
  );
}
