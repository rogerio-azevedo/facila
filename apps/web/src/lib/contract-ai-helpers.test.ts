import { describe, expect, it } from "vitest";

import {
  aiSectionsToTiptapNodes,
  parseTextWithVariablesToTiptapInline,
} from "@/lib/contract-ai-helpers";

describe("contract-ai-helpers", () => {
  it("converte variáveis conhecidas do catálogo e custom.* em pílulas Tiptap contractVariable", () => {
    const nodes = parseTextWithVariablesToTiptapInline(
      "A contratante {{cliente.razao_social}} pagará {{ contrato.valor }} conforme SLA {{custom.prazo_sla}}.",
      [{ key: "prazo_sla", label: "Prazo de SLA", type: "text", required: true }],
    );

    expect(nodes).toEqual([
      { type: "text", text: "A contratante " },
      {
        type: "contractVariable",
        attrs: { key: "cliente.razao_social", label: "Razão Social / Nome Completo" },
      },
      { type: "text", text: " pagará " },
      {
        type: "contractVariable",
        attrs: { key: "contrato.valor", label: "Valor Atual do Contrato" },
      },
      { type: "text", text: " conforme SLA " },
      {
        type: "contractVariable",
        attrs: { key: "custom.prazo_sla", label: "Prazo de SLA" },
      },
      { type: "text", text: "." },
    ]);
  });

  it("mantém chaves desconhecidas e tags condicionais como texto normal", () => {
    const nodes = parseTextWithVariablesToTiptapInline(
      "{{#se contrato.possui_comodato}}Equipamento {{variavel.inexistente}} incluso.{{/se}}",
    );

    expect(nodes.every((n) => n.type === "text")).toBe(true);
    const fullText = nodes.map((n) => String(n.text ?? "")).join("");
    expect(fullText).toBe(
      "{{#se contrato.possui_comodato}}Equipamento {{variavel.inexistente}} incluso.{{/se}}",
    );
  });

  it("converte seções estruturadas da IA em blocos heading e paragraph com alinhamento correto", () => {
    const blocks = aiSectionsToTiptapNodes([
      {
        heading: "CONTRATO — {{documento.codigo}}",
        headingLevel: 1,
        paragraphs: ["   ", "Celebrado entre {{emissor.razao_social}} e {{cliente.razao_social}}."],
      },
      {
        heading: "CLÁUSULA 1ª — DO SLA",
        headingLevel: 2,
        paragraphs: ["Prazo máximo de atendimento conforme {{custom.sla_critico}}."],
      },
    ], [{ key: "sla_critico", label: "SLA Crítico", type: "text", required: false }]);

    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toMatchObject({
      type: "heading",
      attrs: { level: 1, textAlign: "center" },
    });
    expect(blocks[1]).toMatchObject({
      type: "paragraph",
      attrs: { textAlign: "justify" },
    });
    expect(blocks[2]).toMatchObject({
      type: "heading",
      attrs: { level: 2, textAlign: "left" },
    });
    expect(blocks[3]).toEqual({
      type: "paragraph",
      attrs: { textAlign: "justify" },
      content: [
        { type: "text", text: "Prazo máximo de atendimento conforme " },
        { type: "contractVariable", attrs: { key: "custom.sla_critico", label: "SLA Crítico" } },
        { type: "text", text: "." },
      ],
    });
  });
});
