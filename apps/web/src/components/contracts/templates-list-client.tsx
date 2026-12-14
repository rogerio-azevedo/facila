"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  FileTextIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react";

import {
  archiveContractTemplateAction,
  importStarterTemplatesAction,
} from "@/actions/contract-templates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CONTRACT_TEMPLATE_CATEGORY_LABELS,
  CONTRACT_TEMPLATE_SCOPE_LABELS,
  type ContractTemplateCategory,
  type ContractTemplateScope,
} from "@/schemas/contract-templates";

type TemplateCardItem = {
  id: string;
  name: string;
  description: string | null;
  category: ContractTemplateCategory;
  sourceScope: ContractTemplateScope;
  version: number;
  isActive: boolean;
  isStarter: boolean;
  updatedAt: string;
};

export function TemplatesListClient({
  templates,
  canManage,
}: {
  templates: TemplateCardItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);

  function handleImportStarters() {
    setFeedback(null);
    startTransition(async () => {
      const res = await importStarterTemplatesAction();
      if (res.success) {
        setFeedback(
          res.createdCount && res.createdCount > 0
            ? `${res.createdCount} modelo(s) pronto(s) importado(s) com sucesso!`
            : "Todos os modelos iniciais já estão disponíveis na sua biblioteca.",
        );
        router.refresh();
      }
    });
  }

  function handleArchive(id: string, name: string) {
    if (!window.confirm(`Arquivar o modelo "${name}"? Documentos já gerados não serão afetados.`)) {
      return;
    }
    startTransition(async () => {
      await archiveContractTemplateAction(id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      {feedback ? (
        <div className="rounded-lg border border-success/40 bg-success-soft px-4 py-3 text-sm text-success">
          {feedback}
        </div>
      ) : null}

      {templates.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <FileTextIcon className="size-10 text-primary/60" />
            <div className="max-w-md space-y-1">
              <p className="text-base font-semibold text-navy">
                Nenhum modelo cadastrado ainda
              </p>
              <p className="text-sm text-muted-foreground">
                Comece importando nossos 5 modelos jurídicos prontos (Serviços, Comodato, Aditivo,
                Distrato e NDA) conectados às variáveis do Fácila, ou crie seu próprio modelo do
                zero.
              </p>
            </div>
            {canManage ? (
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Button onClick={handleImportStarters} disabled={isPending}>
                  <SparklesIcon className="size-4" />
                  {isPending ? "Importando..." : "Importar 5 modelos prontos"}
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/contracts/templates/new">
                    <PlusIcon className="size-4" />
                    Criar modelo do zero
                  </Link>
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <>
          {canManage ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3">
              <p className="text-xs text-muted-foreground">
                Os modelos usam dados vivos de Clientes, Contratos, Ativos/Comodato, Planos
                Preventivos e Propostas do CRM.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleImportStarters}
                disabled={isPending}
              >
                <SparklesIcon className="size-3.5" />
                Importar modelos prontos
              </Button>
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {templates.map((tpl) => (
              <Card key={tpl.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex rounded-full bg-sky/50 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                      {CONTRACT_TEMPLATE_CATEGORY_LABELS[tpl.category]}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      v{tpl.version}
                    </span>
                  </div>
                  <CardTitle className="mt-2 text-base text-navy">{tpl.name}</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <p className="line-clamp-3 text-xs text-muted-foreground">
                      {tpl.description || "Modelo personalizado com variáveis dinâmicas do ERP."}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Origem: <strong className="text-foreground">{CONTRACT_TEMPLATE_SCOPE_LABELS[tpl.sourceScope]}</strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <Button size="sm" asChild>
                      <Link href={`/contracts/documents/new?templateId=${tpl.id}`}>
                        Usar modelo
                      </Link>
                    </Button>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/contracts/templates/${tpl.id}`}>
                          <PencilIcon className="size-3.5" />
                          Editar
                        </Link>
                      </Button>
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() => handleArchive(tpl.id, tpl.name)}
                          title="Arquivar modelo"
                        >
                          <Trash2Icon className="size-3.5 text-destructive" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
