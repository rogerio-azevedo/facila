import { CONTRACT_VARIABLE_CATALOG } from "@/lib/contract-variables";
import type { TemplateCustomFieldDef } from "@/server/db/schema/contract-templates";

export type AiContractSection = {
  heading?: string | null;
  headingLevel?: 1 | 2 | 3;
  paragraphs: string[];
};

const CATALOG_LABEL_BY_KEY = new Map<string, string>(
  CONTRACT_VARIABLE_CATALOG.map((item) => [item.key, item.label]),
);

const TOKEN_SPLIT_REGEX = /(\{\{\s*[a-zA-Z0-9_.-]+\s*\}\})/g;
const TOKEN_EXTRACT_REGEX = /^\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}$/;

/**
 * Converte texto contendo `{{variavel}}` em nós inline Tiptap (`text` + pílulas `contractVariable`),
 * mantendo blocos condicionais (`{{#se ...}}`) preservados como texto normal para o resolver.
 */
export function parseTextWithVariablesToTiptapInline(
  text: string,
  customFields: TemplateCustomFieldDef[] = [],
): Array<Record<string, unknown>> {
  const customLabelByKey = new Map(customFields.map((f) => [`custom.${f.key}`, f.label]));
  const parts = text.split(TOKEN_SPLIT_REGEX);
  const nodes: Array<Record<string, unknown>> = [];

  for (const part of parts) {
    if (!part) continue;
    const match = part.match(TOKEN_EXTRACT_REGEX);
    if (match?.[1]) {
      const key = match[1];
      const knownLabel = CATALOG_LABEL_BY_KEY.get(key) ?? customLabelByKey.get(key);
      if (knownLabel) {
        nodes.push({
          type: "contractVariable",
          attrs: { key, label: knownLabel },
        });
        continue;
      }
    }
    nodes.push({ type: "text", text: part });
  }

  return nodes;
}

/**
 * Converte seções estruturadas devolvidas pela IA em nós de bloco Tiptap prontos
 * para inserção ou substituição direta no editor visual de modelos.
 */
export function aiSectionsToTiptapNodes(
  sections: AiContractSection[],
  customFields: TemplateCustomFieldDef[] = [],
): Array<Record<string, unknown>> {
  const result: Array<Record<string, unknown>> = [];

  for (const section of sections) {
    const headingText = section.heading?.trim();
    if (headingText) {
      const level = section.headingLevel === 1 || section.headingLevel === 3 ? section.headingLevel : 2;
      result.push({
        type: "heading",
        attrs: { level, textAlign: level === 1 ? "center" : "left" },
        content: parseTextWithVariablesToTiptapInline(headingText, customFields),
      });
    }

    for (const rawParagraph of section.paragraphs) {
      const trimmed = rawParagraph.trim();
      if (!trimmed) continue;
      result.push({
        type: "paragraph",
        attrs: { textAlign: "justify" },
        content: parseTextWithVariablesToTiptapInline(trimmed, customFields),
      });
    }
  }

  return result;
}
