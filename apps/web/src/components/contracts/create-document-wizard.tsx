"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { FileTextIcon, FileUpIcon, SparklesIcon } from "lucide-react";

import { createContractDocumentAction } from "@/actions/contract-documents";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  CONTRACT_DOCUMENT_KIND_LABELS,
  type ContractDocumentKind,
  type SigningOrderMode,
} from "@/schemas/contract-documents";
import { CONTRACT_TEMPLATE_CATEGORY_LABELS } from "@/schemas/contract-templates";
import type { TemplateCustomFieldDef } from "@/server/db/schema/contract-templates";

type TemplateOption = {
  id: string;
  name: string;
  category: keyof typeof CONTRACT_TEMPLATE_CATEGORY_LABELS;
  customFieldsSchema: TemplateCustomFieldDef[];
};

type CreateDocumentWizardProps = {
  templates: TemplateOption[];
  contracts: Array<{ id: string; name: string; clientId: string; clientName?: string }>;
  clients: Array<{ id: string; name: string }>;
  defaultAutoActivate: boolean;
  initial?: {
    sourceMode?: "template" | "external_pdf";
    templateId?: string;
    contractId?: string;
    clientId?: string;
    proposalId?: string;
    readjustmentId?: string;
    kind?: ContractDocumentKind;
    title?: string;
  };
};

const CATEGORY_TO_KIND: Record<string, ContractDocumentKind> = {
  service_contract: "main",
  comodato: "comodato",
  addendum: "addendum",
  termination: "termination",
  sales_contract: "sales",
  nda: "nda",
  other: "other",
};

export function CreateDocumentWizard({
  templates,
  contracts,
  clients,
  defaultAutoActivate,
  initial,
}: CreateDocumentWizardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [sourceMode, setSourceMode] = useState<"template" | "external_pdf">(
    initial?.sourceMode ?? (templates.length > 0 ? "template" : "external_pdf"),
  );
  const [templateId, setTemplateId] = useState<string>(
    initial?.templateId ?? templates[0]?.id ?? "",
  );
  const [contractId, setContractId] = useState<string>(initial?.contractId ?? "none");
  const selectedContract = useMemo(
    () => contracts.find((c) => c.id === contractId) ?? null,
    [contracts, contractId],
  );
  const [clientId, setClientId] = useState<string>(
    initial?.clientId ?? selectedContract?.clientId ?? "none",
  );
  const [kind, setKind] = useState<ContractDocumentKind>(initial?.kind ?? "main");
  const [title, setTitle] = useState<string>(initial?.title ?? "");
  const [signingOrderMode, setSigningOrderMode] = useState<SigningOrderMode>("parallel");
  const [autoActivate, setAutoActivate] = useState<boolean>(defaultAutoActivate);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [externalFile, setExternalFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === templateId) ?? null,
    [templates, templateId],
  );

  function handleSelectTemplate(nextId: string) {
    setTemplateId(nextId);
    const tpl = templates.find((t) => t.id === nextId);
    if (tpl) {
      setKind(CATEGORY_TO_KIND[tpl.category] ?? "main");
      if (!title.trim()) {
        setTitle(selectedContract ? `${tpl.name} — ${selectedContract.name}` : tpl.name);
      }
      const defaults: Record<string, string> = {};
      for (const f of tpl.customFieldsSchema) {
        if (f.defaultValue) defaults[f.key] = f.defaultValue;
      }
      setCustomValues((prev) => ({ ...defaults, ...prev }));
    }
  }

  function handleSelectContract(nextContractId: string) {
    setContractId(nextContractId);
    const found = contracts.find((c) => c.id === nextContractId);
    if (found) {
      setClientId(found.clientId);
      if (!title.trim()) {
        setTitle(selectedTemplate ? `${selectedTemplate.name} — ${found.name}` : found.name);
      }
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (sourceMode === "external_pdf" && !externalFile) {
      setError("Selecione o arquivo PDF que deseja enviar para assinatura.");
      return;
    }

    const effectiveTitle =
      title.trim() ||
      (sourceMode === "external_pdf" && externalFile
        ? externalFile.name.replace(/\.pdf$/i, "")
        : selectedTemplate?.name || "Documento Contratual");

    startTransition(async () => {
      const res = await createContractDocumentAction({
        title: effectiveTitle,
        kind,
        sourceMode,
        templateId: sourceMode === "template" && templateId ? templateId : null,
        contractId: contractId !== "none" ? contractId : null,
        clientId: clientId !== "none" ? clientId : null,
        proposalId: initial?.proposalId ?? null,
        readjustmentId: initial?.readjustmentId ?? null,
        signingOrderMode,
        autoActivateContractOnSign: contractId !== "none" ? autoActivate : false,
        customFieldValuesJson: customValues,
      });

      if (!res.success || !res.documentId) {
        setError(res.error ?? "Não foi possível criar o documento.");
        return;
      }

      if (sourceMode === "external_pdf" && externalFile) {
        const fd = new FormData();
        fd.append("file", externalFile);
        const upResp = await fetch(`/api/contracts/documents/${res.documentId}/external-pdf`, {
          method: "POST",
          body: fd,
        });
        if (!upResp.ok) {
          const json = (await upResp.json().catch(() => ({}))) as { error?: string };
          setError(
            json.error ||
              "Documento criado, mas houve falha ao subir o PDF. Você pode reenviar na próxima tela.",
          );
        }
      }

      router.push(`/contracts/documents/${res.documentId}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Escolha do modo de origem */}
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setSourceMode("template")}
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 text-left transition-all",
            sourceMode === "template"
              ? "border-primary bg-sky/20 ring-1 ring-primary"
              : "bg-card hover:border-primary/40",
          )}
        >
          <SparklesIcon className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-semibold text-navy">Gerar a partir de Modelo do Sistema</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Puxa automaticamente dados de Cliente, Contrato, Ativos em Comodato, Planos
              Preventivos e Proposta.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSourceMode("external_pdf")}
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 text-left transition-all",
            sourceMode === "external_pdf"
              ? "border-primary bg-sky/20 ring-1 ring-primary"
              : "bg-card hover:border-primary/40",
          )}
        >
          <FileUpIcon className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <p className="text-sm font-semibold text-navy">Subir PDF Pronto para Assinatura</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Já tem um contrato pronto em PDF (do seu jurídico ou cliente)? Envie e colete as
              assinaturas digitais pelo Fácila.
            </p>
          </div>
        </button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-navy">Dados e Vínculos no ERP</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {sourceMode === "template" ? (
            <div className="space-y-1.5">
              <Label>Modelo de contrato</Label>
              {templates.length === 0 ? (
                <p className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning">
                  Nenhum modelo ativo cadastrado. Importe nossos modelos prontos em Contratos &gt;
                  Modelos ou utilize a opção &ldquo;Subir PDF Pronto&rdquo;.
                </p>
              ) : (
                <Select value={templateId} onValueChange={handleSelectTemplate}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione um modelo..." />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name} ({CONTRACT_TEMPLATE_CATEGORY_LABELS[t.category]})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="ext-pdf">Arquivo PDF (até 20 MB) *</Label>
              <Input
                id="ext-pdf"
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setExternalFile(f);
                  if (f && !title.trim()) {
                    setTitle(f.name.replace(/\.pdf$/i, ""));
                  }
                }}
              />
              {externalFile ? (
                <p className="flex items-center gap-1.5 text-xs text-primary">
                  <FileTextIcon className="size-3.5" />
                  {externalFile.name} ({(externalFile.size / 1024).toFixed(0)} KB)
                </p>
              ) : null}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Vincular a um Contrato Financeiro (opcional)</Label>
              <Select value={contractId} onValueChange={handleSelectContract}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Documento avulso (sem contrato recorrente)</SelectItem>
                  {contracts.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.clientName ? ` · ${c.clientName}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Cliente vinculado</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum selecionado</SelectItem>
                  {clients.map((cl) => (
                    <SelectItem key={cl.id} value={cl.id}>
                      {cl.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="doc-title">Título do documento *</Label>
              <Input
                id="doc-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Contrato de Prestação de Serviços — Cliente XYZ"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Tipo do documento</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as ContractDocumentKind)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CONTRACT_DOCUMENT_KIND_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Campos personalizados do modelo */}
          {sourceMode === "template" &&
          selectedTemplate &&
          selectedTemplate.customFieldsSchema.length > 0 ? (
            <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-navy">
                Campos Personalizados do Modelo
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {selectedTemplate.customFieldsSchema.map((field) => (
                  <div
                    key={field.key}
                    className={cn(
                      "space-y-1",
                      field.type === "textarea" && "md:col-span-2",
                    )}
                  >
                    <Label htmlFor={`cf-${field.key}`} className="text-xs">
                      {field.label}
                      {field.required ? " *" : ""}
                    </Label>
                    {field.type === "textarea" ? (
                      <textarea
                        id={`cf-${field.key}`}
                        rows={3}
                        required={field.required}
                        value={customValues[field.key] ?? ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder}
                        className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                      />
                    ) : (
                      <Input
                        id={`cf-${field.key}`}
                        type={field.type === "date" ? "date" : "text"}
                        required={field.required}
                        value={customValues[field.key] ?? ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 border-t pt-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Ordem de assinatura</Label>
              <Select
                value={signingOrderMode}
                onValueChange={(v) => setSigningOrderMode(v as SigningOrderMode)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="parallel">
                    Paralela (todos recebem e assinam ao mesmo tempo)
                  </SelectItem>
                  <SelectItem value="sequential">
                    Sequencial (respeita a ordem 1º, 2º, 3º...)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {contractId !== "none" ? (
              <div className="flex items-end pb-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={autoActivate}
                    onChange={(e) => setAutoActivate(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  Ativar o contrato financeiro automaticamente após todas as assinaturas
                </label>
              </div>
            ) : null}
          </div>

          {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => router.back()}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Criando rascunho..." : "Continuar para Revisão e Signatários"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
