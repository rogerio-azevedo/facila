import Link from "next/link";

import { ClientForm } from "@/components/clients/client-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listIssuerOptions } from "@/server/dal/issuers";

export default async function NewClientPage() {
  const [issuers, bankAccounts] = await Promise.all([
    listIssuerOptions(),
    listBankAccountOptions(),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo cliente"
        description="Dados fiscais, cobrança e endereço."
        actions={
          <Button variant="outline" asChild>
            <Link href="/clients">Voltar</Link>
          </Button>
        }
      />
      <ClientForm
        mode="create"
        issuerOptions={issuers.map((i) => ({
          id: i.id,
          label: i.tradeName ? `${i.tradeName} (${i.legalName})` : i.legalName,
        }))}
        bankAccountOptions={bankAccounts.map((b) => ({
          id: b.id,
          label: b.bankCode ? `${b.name} (${b.bankCode})` : b.name,
        }))}
      />
    </div>
  );
}
