"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  AlignCenterIcon,
  AlignJustifyIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BoldIcon,
  Heading1Icon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  MinusIcon,
  PlusIcon,
  QuoteIcon,
  Redo2Icon,
  SearchIcon,
  SparklesIcon,
  TableIcon,
  UnderlineIcon,
  Undo2Icon,
} from "lucide-react";

import { ContractVariableNode } from "@/components/contracts/tiptap-variable-extension";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CONTRACT_VARIABLE_CATALOG,
  CONTRACT_VARIABLE_GROUP_LABELS,
  type ContractVariableGroup,
} from "@/lib/contract-variables";
import { cn } from "@/lib/utils";
import type {
  TemplateCustomFieldDef,
  TiptapDocJson,
} from "@/server/db/schema/contract-templates";

type ContractRichEditorProps = {
  value: TiptapDocJson;
  onChange: (next: TiptapDocJson) => void;
  customFields?: TemplateCustomFieldDef[];
  readOnly?: boolean;
  showVariableSidebar?: boolean;
  minHeightClass?: string;
  externalSyncKey?: number;
};

const GROUPS_ORDER: ContractVariableGroup[] = [
  "cliente",
  "contrato",
  "emissor",
  "tabelas",
  "comercial",
  "documento",
];

export function ContractRichEditor({
  value,
  onChange,
  customFields = [],
  readOnly = false,
  showVariableSidebar = true,
  minHeightClass = "min-h-[460px]",
  externalSyncKey = 0,
}: ContractRichEditorProps) {
  const [varQuery, setVarQuery] = useState("");
  const [activeGroup, setActiveGroup] = useState<ContractVariableGroup | "custom" | "all">("all");
  const lastSyncKeyRef = useRef(0);

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      TableKit.configure({
        table: { resizable: false },
      }),
      Placeholder.configure({
        placeholder:
          "Redija as cláusulas do contrato aqui e clique nas variáveis à direita para puxar dados automáticos do sistema...",
      }),
      ContractVariableNode,
    ],
    content: value,
    onUpdate: ({ editor: instance }) => {
      onChange(instance.getJSON() as TiptapDocJson);
    },
    editorProps: {
      attributes: {
        class: cn(
          "max-w-none px-6 py-5 text-sm leading-relaxed text-foreground focus:outline-none",
          "[&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-navy",
          "[&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-navy",
          "[&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-navy",
          "[&_p]:mb-2.5",
          "[&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-6",
          "[&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:pl-6",
          "[&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-muted-foreground",
          "[&_hr]:my-4 [&_hr]:border-border",
          "[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse",
          "[&_th]:border [&_th]:border-border [&_th]:bg-muted/60 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-navy",
          "[&_td]:border [&_td]:border-border [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:text-xs",
          minHeightClass,
        ),
      },
    },
  });

  useEffect(() => {
    if (!editor || !externalSyncKey || externalSyncKey === lastSyncKeyRef.current) return;
    lastSyncKeyRef.current = externalSyncKey;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, externalSyncKey, value]);

  const filteredVariables = useMemo(() => {
    const q = varQuery.trim().toLowerCase();
    return CONTRACT_VARIABLE_CATALOG.filter((item) => {
      if (activeGroup !== "all" && activeGroup !== "custom" && item.group !== activeGroup) {
        return false;
      }
      if (activeGroup === "custom") return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [varQuery, activeGroup]);

  const filteredCustomFields = useMemo(() => {
    if (activeGroup !== "all" && activeGroup !== "custom") return [];
    const q = varQuery.trim().toLowerCase();
    return customFields.filter((f) => {
      if (!q) return true;
      return f.label.toLowerCase().includes(q) || f.key.toLowerCase().includes(q);
    });
  }, [customFields, varQuery, activeGroup]);

  function insertVariable(key: string, label: string, isBlock?: boolean) {
    if (!editor || readOnly) return;
    if (isBlock) {
      editor
        .chain()
        .focus()
        .insertContent([
          {
            type: "paragraph",
            content: [{ type: "contractVariable", attrs: { key, label } }],
          },
          { type: "paragraph" },
        ])
        .run();
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent({
        type: "contractVariable",
        attrs: { key, label },
      })
      .insertContent(" ")
      .run();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px]">
      <div className="flex flex-col overflow-hidden rounded-lg border bg-card">
        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-1 border-b bg-muted/30 px-2.5 py-2">
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("heading", { level: 1 }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 1 }).run()}
              title="Título principal"
            >
              <Heading1Icon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("heading", { level: 2 }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
              title="Título de cláusula"
            >
              <Heading2Icon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("heading", { level: 3 }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
              title="Subtítulo"
            >
              <Heading3Icon className="size-3.5" />
            </Button>

            <span className="mx-1 h-4 w-px bg-border" />

            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("bold") ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleBold().run()}
              title="Negrito"
            >
              <BoldIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("italic") ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              title="Itálico"
            >
              <ItalicIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("underline") ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              title="Sublinhado"
            >
              <UnderlineIcon className="size-3.5" />
            </Button>

            <span className="mx-1 h-4 w-px bg-border" />

            <Button
              type="button"
              size="sm"
              variant={editor?.isActive({ textAlign: "left" }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().setTextAlign("left").run()}
              title="Alinhar à esquerda"
            >
              <AlignLeftIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive({ textAlign: "center" }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().setTextAlign("center").run()}
              title="Centralizar"
            >
              <AlignCenterIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive({ textAlign: "right" }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().setTextAlign("right").run()}
              title="Alinhar à direita"
            >
              <AlignRightIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive({ textAlign: "justify" }) ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().setTextAlign("justify").run()}
              title="Justificar"
            >
              <AlignJustifyIcon className="size-3.5" />
            </Button>

            <span className="mx-1 h-4 w-px bg-border" />

            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("bulletList") ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              title="Lista com marcadores"
            >
              <ListIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("orderedList") ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              title="Lista numerada"
            >
              <ListOrderedIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant={editor?.isActive("blockquote") ? "secondary" : "ghost"}
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
              title="Destaque / citação"
            >
              <QuoteIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() =>
                editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
              }
              title="Inserir tabela"
            >
              <TableIcon className="size-3.5" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              onClick={() => editor?.chain().focus().setHorizontalRule().run()}
              title="Linha divisória"
            >
              <MinusIcon className="size-3.5" />
            </Button>

            <div className="ml-auto flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2"
                onClick={() => editor?.chain().focus().undo().run()}
                disabled={!editor?.can().undo()}
                title="Desfazer"
              >
                <Undo2Icon className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2"
                onClick={() => editor?.chain().focus().redo().run()}
                disabled={!editor?.can().redo()}
                title="Refazer"
              >
                <Redo2Icon className="size-3.5" />
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex-1 overflow-y-auto bg-card">
          <EditorContent editor={editor} />
        </div>
      </div>

      {showVariableSidebar && !readOnly ? (
        <aside className="flex max-h-[620px] flex-col rounded-lg border bg-card">
          <div className="space-y-2.5 border-b p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-navy">
              <SparklesIcon className="size-3.5 text-primary" />
              Dados do Sistema (Variáveis)
            </div>
            <p className="text-xs text-muted-foreground">
              Clique em qualquer campo para inseri-lo no texto. Ao gerar o contrato, o Fácila
              preenche tudo automaticamente.
            </p>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-2.5 left-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={varQuery}
                onChange={(e) => setVarQuery(e.target.value)}
                placeholder="Buscar variável (ex.: CNPJ, valor, comodato)..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setActiveGroup("all")}
                className={cn(
                  "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                  activeGroup === "all"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                Todas
              </button>
              {GROUPS_ORDER.map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => setActiveGroup(group)}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                    activeGroup === group
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                >
                  {CONTRACT_VARIABLE_GROUP_LABELS[group].split(" ")[0]}
                </button>
              ))}
              {customFields.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setActiveGroup("custom")}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                    activeGroup === "custom"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                >
                  Personalizados
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {filteredCustomFields.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                  Campos Personalizados deste Modelo
                </p>
                {filteredCustomFields.map((field) => (
                  <button
                    key={field.key}
                    type="button"
                    onClick={() => insertVariable(`custom.${field.key}`, field.label)}
                    className="flex w-full items-start justify-between gap-2 rounded-md border border-primary/20 bg-sky/15 p-2 text-left transition-colors hover:border-primary/50 hover:bg-sky/30"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-navy">{field.label}</p>
                      <p className="truncate font-mono text-[10px] text-muted-foreground">
                        {`{{custom.${field.key}}}`}
                      </p>
                    </div>
                    <PlusIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  </button>
                ))}
              </div>
            ) : null}

            {filteredVariables.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => insertVariable(item.key, item.label, item.isBlock)}
                className="flex w-full items-start justify-between gap-2 rounded-md border bg-background/60 p-2 text-left transition-colors hover:border-primary/50 hover:bg-sky/20"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-foreground">{item.label}</p>
                  <p className="truncate font-mono text-[10px] text-primary">{`{{${item.key}}}`}</p>
                  <p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">
                    Ex.: {item.sampleValue}
                  </p>
                </div>
                <PlusIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
              </button>
            ))}

            {filteredVariables.length === 0 && filteredCustomFields.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                Nenhuma variável encontrada para &ldquo;{varQuery}&rdquo;.
              </p>
            ) : null}
          </div>
        </aside>
      ) : null}
    </div>
  );
}
