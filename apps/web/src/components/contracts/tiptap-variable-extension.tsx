"use client";

import {
  mergeAttributes,
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { XIcon } from "lucide-react";

function ContractVariableBadge({ node, deleteNode, editor }: NodeViewProps) {
  const key = String(node.attrs.key ?? "");
  const label = String(node.attrs.label ?? key);
  const isBlock = key.startsWith("tabela.") || key === "bloco.assinaturas";
  const isEditable = editor.isEditable;

  return (
    <NodeViewWrapper as="span" className="mx-0.5 inline-flex align-baseline">
      <span
        contentEditable={false}
        className={
          isBlock
            ? "inline-flex items-center gap-1 rounded-md border border-primary/40 bg-sky/40 px-2 py-0.5 text-xs font-semibold text-navy select-none"
            : "inline-flex items-center gap-1 rounded border border-primary/30 bg-sky/30 px-1.5 py-0.5 font-mono text-xs font-medium text-navy select-none"
        }
        title={`Variável do sistema: {{${key}}}`}
      >
        <span>{label}</span>
        {isEditable ? (
          <button
            type="button"
            tabIndex={-1}
            onClick={deleteNode}
            aria-label={`Remover variável ${label}`}
            className="rounded p-0.5 text-navy/60 transition-colors hover:bg-primary/15 hover:text-destructive"
          >
            <XIcon className="size-3" />
          </button>
        ) : null}
      </span>
    </NodeViewWrapper>
  );
}

export const ContractVariableNode = Node.create({
  name: "contractVariable",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      key: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-var-key") ?? "",
        renderHTML: (attrs) => ({ "data-var-key": String(attrs.key ?? "") }),
      },
      label: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-var-label") ?? "",
        renderHTML: (attrs) => ({ "data-var-label": String(attrs.label ?? "") }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="contract-variable"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const label = String(HTMLAttributes["data-var-label"] || HTMLAttributes["data-var-key"] || "");
    return [
      "span",
      mergeAttributes({ "data-type": "contract-variable" }, HTMLAttributes),
      `{{${label}}}`,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ContractVariableBadge);
  },
});
