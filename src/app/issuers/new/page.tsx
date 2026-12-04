import Link from "next/link";

import { IssuerForm } from "@/components/issuers/issuer-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { hasDefaultIssuer, listProxyEligibleIssuers } from "@/server/dal/issuers";

export default async function NewIssuerPage() {
  const [hasDefault, bankAccounts, proxyEligibleIssuers] = await Promise.all([
    hasDefaultIssuer(),
    listBankAccountOptions(),
    listProxyEligibleIssuers(),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo emissor"
        description="Cadastre a pessoa jurídica emitente de NFS-e (certificado A1 próprio ou MEI por procuração eletrônica RFB)."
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
        proxyEligibleIssuers={proxyEligibleIssuers}
        initialIssuer={{ isDefault: !hasDefault }}
      />
    </div>
  );
}
