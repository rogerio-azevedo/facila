import Link from "next/link";
import { notFound } from "next/navigation";

import { TemplateEditorWorkspace } from "@/components/contracts/template-editor-workspace";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listClientOptions } from "@/server/dal/clients";
import { getContractTemplateById } from "@/server/dal/contract-templates";
import { listContractOptions } from "@/server/dal/contracts";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function EditContractTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireCompanyPagePermission("contract-templates:manage");
  const { id } = await params;

  const [template, contractsList, clientsList] = await Promise.all([
    getContractTemplateById(id),
    listContractOptions(),
    listClientOptions(),
  ]);

  if (!template) {
    notFound();
  }

  const clientById = new Map(clientsList.map((c) => [c.id, c.name] as const));

  return (
    <div className="space-y-4">
      <PageHeader
        title={template.name}
        description={`Editando modelo v${template.version} · Alterações valem para os próximos contratos emitidos.`}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link href={`/contracts/documents/new?templateId=${template.id}`}>Usar modelo</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/contracts/templates">Voltar</Link>
            </Button>
          </div>
        }
      />

      <TemplateEditorWorkspace
        mode="edit"
        templateId={template.id}
        initial={{
          name: template.name,
          description: template.description ?? "",
          category: template.category,
          sourceScope: template.sourceScope,
          contentJson: template.contentJson,
          customFieldsSchema: template.customFieldsSchema,
          pageSettingsJson: template.pageSettingsJson,
          isActive: template.isActive,
        }}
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
