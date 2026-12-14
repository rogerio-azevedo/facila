"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  EyeIcon,
  FileDownIcon,
  FileTextIcon,
  PlusIcon,
  SaveIcon,
  SparklesIcon,
  Trash2Icon,
  Wand2Icon,
} from "lucide-react";

import {
  createContractTemplateAction,
  updateContractTemplateAction,
} from "@/actions/contract-templates";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CONTRACT_TEMPLATE_CATEGORY_LABELS,
  CONTRACT_TEMPLATE_SCOPE_LABELS,
  type ContractTemplateCategory,
  type ContractTemplateScope,
} from "@/schemas/contract-templates";
import type {
  TemplateCustomFieldDef,
  TemplatePageSettings,
  TiptapDocJson,
} from "@/server/db/schema/contract-templates";

const ContractRichEditor = dynamic(
  () =>
    import("@/components/contracts/contract-rich-editor").then((m) => m.ContractRichEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[460px] items-center justify-center rounded-lg border bg-card text-sm text-muted-foreground">
        Carregando editor de modelos...
      </div>
    ),
  },
);

type TemplateEditorWorkspaceProps = {
  mode: "create" | "edit";
  templateId?: string;
  initial?: {
    name: string;
    description: string;
    category: ContractTemplateCategory;
    sourceScope: ContractTemplateScope;
    contentJson: TiptapDocJson;
    customFieldsSchema: TemplateCustomFieldDef[];
    pageSettingsJson: TemplatePageSettings;
    isActive: boolean;
  };
  sampleContracts: Array<{ id: string; name: string; clientName?: string }>;
  sampleClients: Array<{ id: string; name: string }>;
};

const EMPTY_DOC: TiptapDocJson = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 1, textAlign: "center" },
      content: [{ type: "text", text: "CONTRATO DE PRESTAÇÃO DE SERVIÇOS — {{documento.codigo}}" }],
    },
    {
      type: "paragraph",
      attrs: { textAlign: "justify" },
      content: [
        {
          type: "text",
          text: "Pelo presente instrumento particular, {{emissor.razao_social}} (CNPJ {{emissor.cnpj}}) e {{cliente.razao_social}} (CPF/CNPJ {{cliente.documento}}) celebram o presente contrato.",
        },
      ],
    },
    {
      type: "paragraph",
      content: [{ type: "text", text: "{{bloco.assinaturas}}" }],
    },
  ],
};

function slugifyFieldKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
}

export function TemplateEditorWorkspace({
  mode,
  templateId,
  initial,
  sampleContracts,
  sampleClients,
}: TemplateEditorWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState<ContractTemplateCategory>(
    initial?.category ?? "service_contract",
  );
  const [sourceScope, setSourceScope] = useState<ContractTemplateScope>(
    initial?.sourceScope ?? "contract",
  );
  const [contentJson, setContentJson] = useState<TiptapDocJson>(initial?.contentJson ?? EMPTY_DOC);
  const [customFields, setCustomFields] = useState<TemplateCustomFieldDef[]>(
    initial?.customFieldsSchema ?? [],
  );
  const [pageSettings, setPageSettings] = useState<TemplatePageSettings>(
    initial?.pageSettingsJson ?? {
      showLogo: true,
      showHeader: true,
      showFooter: true,
      showPageNumbers: true,
    },
  );
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);

  // Novo campo personalizado
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] =
    useState<TemplateCustomFieldDef["type"]>("text");
  const [newFieldRequired, setNewFieldRequired] = useState(false);

  // Preview com dados reais
  const [previewContractId, setPreviewContractId] = useState<string>("sample");
  const [previewClientId, setPreviewClientId] = useState<string>("none");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  // Assistente de IA (redigir cláusula / importar contrato antigo)
  const [externalSyncKey, setExternalSyncKey] = useState(0);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMode, setAiMode] = useState<"draft_clause" | "import_to_template">("draft_clause");
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiSourceText, setAiSourceText] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    suggestedTitle: string | null;
    summaryNotes: string;
    tiptapNodes: Array<Record<string, unknown>>;
    suggestedCustomFields: TemplateCustomFieldDef[];
    modelUsed: string;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleAddCustomField() {
    const label = newFieldLabel.trim();
    if (!label) return;
    const key = slugifyFieldKey(label) || `campo_${customFields.length + 1}`;
    if (customFields.some((f) => f.key === key)) {
      setError(`Já existe um campo personalizado com a chave "${key}".`);
      return;
    }
    setCustomFields((prev) => [
      ...prev,
      {
        key,
        label,
        type: newFieldType,
        required: newFieldRequired,
      },
    ]);
    setNewFieldLabel("");
    setNewFieldRequired(false);
    setError(null);
  }

  function handleRemoveCustomField(key: string) {
    setCustomFields((prev) => prev.filter((f) => f.key !== key));
  }

  function mergeSuggestedCustomFields(suggested: TemplateCustomFieldDef[]) {
    if (suggested.length === 0) return;
    setCustomFields((prev) => {
      const existing = new Set(prev.map((f) => f.key));
      const additions = suggested.filter((f) => !existing.has(f.key));
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  }

  async function handleRunAiAssist() {
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);
    try {
      const payload =
        aiMode === "draft_clause"
          ? { mode: "draft_clause" as const, prompt: aiPrompt, category }
          : { mode: "import_to_template" as const, sourceText: aiSourceText, category };
      const resp = await fetch("/api/contracts/templates/ai-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await resp.json()) as {
        suggestedTitle?: string | null;
        summaryNotes?: string;
        tiptapNodes?: Array<Record<string, unknown>>;
        suggestedCustomFields?: TemplateCustomFieldDef[];
        modelUsed?: string;
        error?: string;
      };
      if (!resp.ok || !json.tiptapNodes) {
        setAiError(json.error || "Não foi possível gerar o conteúdo com IA.");
        return;
      }
      setAiResult({
        suggestedTitle: json.suggestedTitle ?? null,
        summaryNotes: json.summaryNotes ?? "",
        tiptapNodes: json.tiptapNodes,
        suggestedCustomFields: json.suggestedCustomFields ?? [],
        modelUsed: json.modelUsed ?? "gemini",
      });
    } catch {
      setAiError("Erro de conexão ao consultar o assistente de IA.");
    } finally {
      setAiLoading(false);
    }
  }

  function handleApplyAiAppend() {
    if (!aiResult || aiResult.tiptapNodes.length === 0) return;
    setContentJson((prev) => ({
      type: "doc",
      content: [...(prev.content ?? []), ...aiResult.tiptapNodes],
    }));
    mergeSuggestedCustomFields(aiResult.suggestedCustomFields);
    setExternalSyncKey((k) => k + 1);
    setAiOpen(false);
    setAiResult(null);
    setSuccessMsg("Cláusula gerada por IA inserida no final do modelo. Revise antes de salvar.");
  }

  function handleApplyAiReplace() {
    if (!aiResult || aiResult.tiptapNodes.length === 0) return;
    setContentJson({
      type: "doc",
      content: aiResult.tiptapNodes,
    });
    if (!name.trim() && aiResult.suggestedTitle) {
      setName(aiResult.suggestedTitle);
    }
    mergeSuggestedCustomFields(aiResult.suggestedCustomFields);
    setExternalSyncKey((k) => k + 1);
    setAiOpen(false);
    setAiResult(null);
    setSuccessMsg(
      "Contrato importado e convertido em variáveis automáticas do ERP. Revise antes de salvar.",
    );
  }

  function buildPreviewPayload(format: "html" | "pdf") {
    return {
      format,
      title: name.trim() || "Prévia de Modelo",
      contentJson,
      pageSettings,
      contractId: previewContractId !== "sample" ? previewContractId : null,
      clientId: previewClientId !== "none" ? previewClientId : null,
    };
  }

  async function handleOpenHtmlPreview() {
    setPreviewLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/contracts/templates/preview-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPreviewPayload("html")),
      });
      const json = (await resp.json()) as { html?: string; error?: string };
      if (!resp.ok || !json.html) {
        setError(json.error || "Não foi possível gerar a prévia.");
        return;
      }
      setPreviewHtml(json.html);
      setPreviewOpen(true);
    } catch {
      setError("Erro de comunicação ao gerar prévia.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleDownloadTestPdf() {
    setPdfLoading(true);
    setError(null);
    try {
      const resp = await fetch("/api/contracts/templates/preview-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPreviewPayload("pdf")),
      });
      if (!resp.ok) {
        setError("Não foi possível gerar o PDF de teste.");
        return;
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch {
      setError("Erro ao gerar PDF de teste.");
    } finally {
      setPdfLoading(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const payload = {
        name,
        description,
        category,
        sourceScope,
        contentJson,
        customFieldsSchema: customFields,
        defaultSignersConfig: [],
        pageSettingsJson: pageSettings,
        isActive,
      };

      const res =
        mode === "create"
          ? await createContractTemplateAction(payload)
          : await updateContractTemplateAction(templateId!, payload);

      if (!res.success) {
        setError(res.error ?? "Não foi possível salvar o modelo.");
        return;
      }

      if (mode === "create" && "templateId" in res && res.templateId) {
        router.push(`/contracts/templates/${res.templateId}`);
        router.refresh();
      } else {
        setSuccessMsg("Modelo salvo com sucesso!");
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* Metadados + Barra de Preview */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base text-navy">Identificação do Modelo</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setAiError(null);
                  setAiOpen(true);
                }}
              >
                <SparklesIcon className="size-4 text-primary" />
                Assistente IA
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleOpenHtmlPreview()}
                disabled={previewLoading}
              >
                <EyeIcon className="size-4" />
                {previewLoading ? "Gerando..." : "Pré-visualizar"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadTestPdf()}
                disabled={pdfLoading}
              >
                <FileDownIcon className="size-4" />
                {pdfLoading ? "Gerando PDF..." : "PDF de teste"}
              </Button>
              <Button type="submit" size="sm" disabled={isPending}>
                <SaveIcon className="size-4" />
                {isPending ? "Salvando..." : "Salvar modelo"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="tpl-name">Nome do modelo *</Label>
              <Input
                id="tpl-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Contrato de Prestação de Serviços Mensais"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Categoria</Label>
              <Select
                value={category}
                onValueChange={(v) => setCategory(v as ContractTemplateCategory)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CONTRACT_TEMPLATE_CATEGORY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="tpl-desc">Descrição interna (uso da equipe)</Label>
              <Input
                id="tpl-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Quando usar este modelo (ex.: clientes com comodato e preventiva)"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Origem principal dos dados</Label>
              <Select
                value={sourceScope}
                onValueChange={(v) => setSourceScope(v as ContractTemplateScope)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CONTRACT_TEMPLATE_SCOPE_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Seletor de registro real para teste de prévia */}
          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/25 p-3">
            <div className="min-w-[220px] flex-1 space-y-1">
              <Label className="text-xs text-muted-foreground">
                Testar prévia usando contrato real do ERP
              </Label>
              <Select
                value={previewContractId}
                onValueChange={(v) => {
                  setPreviewContractId(v);
                  if (v !== "sample") setPreviewClientId("none");
                }}
              >
                <SelectTrigger className="h-8 bg-card text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sample">Dados de exemplo (fictícios)</SelectItem>
                  {sampleContracts.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.clientName ? ` — ${c.clientName}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-[200px] flex-1 space-y-1">
              <Label className="text-xs text-muted-foreground">
                Ou testar com cliente específico
              </Label>
              <Select
                value={previewClientId}
                onValueChange={(v) => {
                  setPreviewClientId(v);
                  if (v !== "none") setPreviewContractId("sample");
                }}
              >
                <SelectTrigger className="h-8 bg-card text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum selecionado</SelectItem>
                  {sampleClients.map((cl) => (
                    <SelectItem key={cl.id} value={cl.id}>
                      {cl.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="size-4 rounded border-input accent-primary"
              />
              Modelo ativo para emissão
            </label>
          </div>

          {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
          {successMsg ? <p className="text-sm font-medium text-success">{successMsg}</p> : null}
        </CardContent>
      </Card>

      {/* Editor Rico com Painel de Variáveis */}
      <ContractRichEditor
        value={contentJson}
        onChange={setContentJson}
        customFields={customFields}
        externalSyncKey={externalSyncKey}
      />

      {/* Campos Personalizados + Cabeçalho/Rodapé */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-navy">
              Campos Personalizados deste Modelo
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Informações preenchidas na hora de gerar cada contrato (ex.: nome do sócio do cliente,
              observação de SLA, prazo específico).
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Input
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                placeholder="Nome do campo (ex.: Local de instalação)"
                className="min-w-[180px] flex-1"
              />
              <Select
                value={newFieldType}
                onValueChange={(v) => setNewFieldType(v as TemplateCustomFieldDef["type"])}
              >
                <SelectTrigger className="w-[130px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="text">Texto curto</SelectItem>
                  <SelectItem value="textarea">Texto longo</SelectItem>
                  <SelectItem value="date">Data</SelectItem>
                  <SelectItem value="currency">Moeda</SelectItem>
                  <SelectItem value="number">Número</SelectItem>
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" onClick={handleAddCustomField}>
                <PlusIcon className="size-4" />
                Adicionar
              </Button>
            </div>

            {customFields.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-center text-xs text-muted-foreground">
                Nenhum campo personalizado. Você pode usar apenas as variáveis automáticas do ERP ou
                adicionar campos extras acima.
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {customFields.map((field) => (
                  <div
                    key={field.key}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-medium text-foreground">{field.label}</p>
                      <p className="font-mono text-[11px] text-primary">{`{{custom.${field.key}}}`}</p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveCustomField(field.key)}
                    >
                      <Trash2Icon className="size-3.5 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-navy">Aparência do PDF Gerado</CardTitle>
            <p className="text-xs text-muted-foreground">
              Configure cabeçalho, rodapé e numeração das páginas do documento final.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="hdr-sub">Subtítulo do cabeçalho</Label>
              <Input
                id="hdr-sub"
                value={pageSettings.headerSubtitle ?? ""}
                onChange={(e) =>
                  setPageSettings((p) => ({ ...p, headerSubtitle: e.target.value }))
                }
                placeholder="Ex.: Contrato de Prestação de Serviços"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ftr-txt">Texto do rodapé (opcional)</Label>
              <Input
                id="ftr-txt"
                value={pageSettings.footerText ?? ""}
                onChange={(e) => setPageSettings((p) => ({ ...p, footerText: e.target.value }))}
                placeholder="Deixe vazio para exibir o código de verificação automático"
              />
            </div>
            <div className="flex flex-wrap gap-4 pt-1 text-xs">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageSettings.showHeader !== false}
                  onChange={(e) =>
                    setPageSettings((p) => ({ ...p, showHeader: e.target.checked }))
                  }
                  className="size-4 accent-primary"
                />
                Exibir cabeçalho institucional
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageSettings.showFooter !== false}
                  onChange={(e) =>
                    setPageSettings((p) => ({ ...p, showFooter: e.target.checked }))
                  }
                  className="size-4 accent-primary"
                />
                Exibir rodapé
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={pageSettings.showPageNumbers !== false}
                  onChange={(e) =>
                    setPageSettings((p) => ({ ...p, showPageNumbers: e.target.checked }))
                  }
                  className="size-4 accent-primary"
                />
                Numeração &ldquo;Página X de Y&rdquo;
              </label>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Modal de Prévia HTML */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-navy">Pré-visualização com Variáveis Resolvidas</DialogTitle>
          </DialogHeader>
          <div
            className="rounded-lg border bg-card p-6 text-sm leading-relaxed text-foreground [&_h1]:mb-3 [&_h1]:text-center [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-navy [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-navy [&_p]:mb-2.5 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:text-xs [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold"
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </DialogContent>
      </Dialog>

      {/* Modal Assistente de IA para Modelos */}
      <Dialog open={aiOpen} onOpenChange={setAiOpen}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-navy">
              <SparklesIcon className="size-4 text-primary" />
              Assistente de IA para Modelos de Contratos
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/30 p-1">
              <button
                type="button"
                onClick={() => {
                  setAiMode("draft_clause");
                  setAiResult(null);
                  setAiError(null);
                }}
                className={
                  aiMode === "draft_clause"
                    ? "flex items-center justify-center gap-1.5 rounded-md bg-card px-3 py-2 text-xs font-semibold text-navy shadow-xs"
                    : "flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                }
              >
                <Wand2Icon className="size-3.5 text-primary" />
                Redigir Cláusula com IA
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiMode("import_to_template");
                  setAiResult(null);
                  setAiError(null);
                }}
                className={
                  aiMode === "import_to_template"
                    ? "flex items-center justify-center gap-1.5 rounded-md bg-card px-3 py-2 text-xs font-semibold text-navy shadow-xs"
                    : "flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                }
              >
                <FileTextIcon className="size-3.5 text-primary" />
                Importar Contrato Antigo
              </button>
            </div>

            {aiMode === "draft_clause" ? (
              <div className="space-y-1.5">
                <Label htmlFor="ai-clause-prompt" className="text-xs">
                  Descreva a cláusula que deseja redigir
                </Label>
                <textarea
                  id="ai-clause-prompt"
                  rows={4}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ex.: Crie uma cláusula de SLA de atendimento técnico com prazo de 4 horas úteis para chamados críticos, multa de 10% por rescisão antecipada e referência automática ao valor mensal do contrato."
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="ai-import-text" className="text-xs">
                  Cole o texto do seu contrato antigo (Word / PDF / Google Docs)
                </Label>
                <textarea
                  id="ai-import-text"
                  rows={8}
                  value={aiSourceText}
                  onChange={(e) => setAiSourceText(e.target.value)}
                  placeholder="Cole aqui o texto completo do contrato existente. A IA vai organizar as cláusulas e trocar automaticamente nomes, CNPJs, valores, datas e equipamentos pelas variáveis dinâmicas {{...}} do Fácila ERP."
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-xs text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                Usa o Google Gemini configurado em Configurações de IA da empresa.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleRunAiAssist()}
                disabled={
                  aiLoading ||
                  (aiMode === "draft_clause"
                    ? aiPrompt.trim().length < 8
                    : aiSourceText.trim().length < 40)
                }
              >
                <SparklesIcon className="size-4" />
                {aiLoading
                  ? "Processando com IA..."
                  : aiMode === "draft_clause"
                    ? "Gerar cláusula"
                    : "Converter em modelo com variáveis"}
              </Button>
            </div>

            {aiError ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {aiError}
              </div>
            ) : null}

            {aiResult ? (
              <div className="space-y-3 rounded-lg border border-primary/30 bg-sky/15 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-navy">
                    Conteúdo pronto ({aiResult.tiptapNodes.length} bloco(s) gerado(s))
                  </p>
                  <span className="rounded-full bg-card px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {aiResult.modelUsed}
                  </span>
                </div>

                {aiResult.suggestedTitle ? (
                  <p className="text-foreground">
                    Título sugerido: <strong>{aiResult.suggestedTitle}</strong>
                  </p>
                ) : null}

                <p className="text-muted-foreground">{aiResult.summaryNotes}</p>

                {aiResult.suggestedCustomFields.length > 0 ? (
                  <div className="space-y-1">
                    <p className="font-semibold text-navy">
                      Campos personalizados sugeridos ({aiResult.suggestedCustomFields.length}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {aiResult.suggestedCustomFields.map((cf) => (
                        <span
                          key={cf.key}
                          className="rounded border border-primary/25 bg-card px-2 py-0.5 font-mono text-[11px] text-primary"
                        >
                          {cf.label} ({`{{custom.${cf.key}}}`})
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  {aiMode === "draft_clause" ? (
                    <Button type="button" size="sm" onClick={handleApplyAiAppend}>
                      <PlusIcon className="size-4" />
                      Inserir no final do modelo
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleApplyAiAppend}
                      >
                        Anexar ao texto atual
                      </Button>
                      <Button type="button" size="sm" onClick={handleApplyAiReplace}>
                        Substituir conteúdo do modelo
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ) : null}

            <p className="rounded-md border bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
              <strong>Aviso jurídico:</strong> Cláusulas redigidas ou convertidas por inteligência
              artificial funcionam como ponto de partida produtivo e devem sempre passar por revisão
              do responsável jurídico da empresa antes da emissão a clientes.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </form>
  );
}
