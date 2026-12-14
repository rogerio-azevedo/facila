import Link from "next/link";

import { CreateDocumentWizard } from "@/components/contracts/create-document-wizard";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import type { ContractDocumentKind } from "@/schemas/contract-documents";
import { listClientOptions } from "@/server/dal/clients";
import { getCompanyContractSettings } from "@/server/dal/company-contract-settings";
import { listContractTemplates } from "@/server/dal/contract-templates";
import { listContractOptions } from "@/server/dal/contracts";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function NewContractDocumentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCompanyPagePermission("contract-documents:manage");
  const params = await searchParams;

  const [templates, contractsList, clientsList, settings] = await Promise.all([
    listContractTemplates({ activeOnly: true }),
    listContractOptions(),
    listClientOptions(),
    getCompanyContractSettings(),
  ]);

  const clientById = new Map(clientsList.map((c) => [c.id, c.name] as const));

  const getParam = (key: string) =>
    typeof params[key] === "string" ? (params[key] as string) : undefined;

  const sourceModeParam = getParam("sourceMode");
  const kindParam = getParam("kind") as ContractDocumentKind | undefined;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Novo Documento para Assinatura"
        description="Gere um contrato a partir de um modelo inteligente conectado ao ERP ou suba um PDF pronto."
        actions={
          <Button variant="outline" asChild>
            <Link href="/contracts/documents">Voltar</Link>
          </Button>
        }
      />

      <CreateDocumentWizard
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          customFieldsSchema: t.customFieldsSchema,
        }))}
        contracts={contractsList.map((c) => ({
          id: c.id,
          name: c.name,
          clientId: c.clientId,
          clientName: clientById.get(c.clientId),
        }))}
        clients={clientsList}
        defaultAutoActivate={settings.autoActivateContractOnSign}
        initial={{
          sourceMode:
            sourceModeParam === "external_pdf" || sourceModeParam === "template"
              ? sourceModeParam
              : undefined,
          templateId: getParam("templateId"),
          contractId: getParam("contractId"),
          clientId: getParam("clientId"),
          proposalId: getParam("proposalId"),
          readjustmentId: getParam("readjustmentId"),
          kind: kindParam,
          title: getParam("title"),
        }}
      />
    </div>
  );
}
