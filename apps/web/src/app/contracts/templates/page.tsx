import Link from "next/link";
import { PlusIcon } from "lucide-react";

import { TemplatesListClient } from "@/components/contracts/templates-list-client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { listContractTemplates } from "@/server/dal/contract-templates";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function ContractTemplatesPage() {
  const ctx = await requireCompanyPagePermission("contract-templates:read");
  const templates = await listContractTemplates();
  const canManage = can(ctx, "contract-templates:manage");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Modelos de Contratos"
        description="Crie minutas reutilizáveis com variáveis dinâmicas puxadas direto do ERP."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link href="/contracts">Voltar</Link>
            </Button>
            {canManage ? (
              <Button asChild>
                <Link href="/contracts/templates/new">
                  <PlusIcon className="size-4" />
                  Novo modelo
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      <TemplatesListClient
        canManage={canManage}
        templates={templates.map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
          category: t.category,
          sourceScope: t.sourceScope,
          version: t.version,
          isActive: t.isActive,
          isStarter: t.isStarter,
          updatedAt: t.updatedAt.toISOString(),
        }))}
      />
    </div>
  );
}
