import Link from "next/link";

import { ClientForm } from "@/components/clients/client-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { resolveReturnTo } from "@/lib/return-to";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listIssuerOptions } from "@/server/dal/issuers";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type NewClientPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NewClientPage({ searchParams }: NewClientPageProps) {
  await requireCompanyPagePermission("clients:manage");
  const [params, issuers, bankAccounts] = await Promise.all([
    searchParams,
    listIssuerOptions(),
    listBankAccountOptions(),
  ]);
  const backHref = resolveReturnTo(params.returnTo, "/clients");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo cliente"
        description="Dados fiscais, cobrança e endereço."
        actions={
          <Button variant="outline" asChild>
            <Link href={backHref}>Voltar</Link>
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
