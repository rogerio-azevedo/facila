import Link from "next/link";

import { TemplateEditorWorkspace } from "@/components/contracts/template-editor-workspace";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listClientOptions } from "@/server/dal/clients";
import { listContractOptions } from "@/server/dal/contracts";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function NewContractTemplatePage() {
  await requireCompanyPagePermission("contract-templates:manage");

  const [contractsList, clientsList] = await Promise.all([
    listContractOptions(),
    listClientOptions(),
  ]);
  const clientById = new Map(clientsList.map((c) => [c.id, c.name] as const));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo Modelo de Contrato"
        description="Monte seu modelo com variáveis automáticas do sistema e teste o PDF com dados reais."
        actions={
          <Button variant="outline" asChild>
            <Link href="/contracts/templates">Voltar</Link>
          </Button>
        }
      />

      <TemplateEditorWorkspace
        mode="create"
        sampleContracts={contractsList.slice(0, 40).map((c) => ({
          id: c.id,
          name: c.name,
          clientName: clientById.get(c.clientId),
        }))}
        sampleClients={clientsList.slice(0, 60)}
      />
    </div>
  );
}
