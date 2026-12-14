import { describe, expect, it } from "vitest";

import {
  buildSampleRenderContext,
  currencyToExtensivePtBr,
  maskCpfForPublic,
  maskEmailForPublic,
  renderTiptapDocToSafeHtml,
  resolveTiptapDocWithContext,
} from "@/lib/contract-variables";
import type { TiptapDocJson } from "@/server/db/schema/contract-templates";

describe("contract-variables", () => {
  it("converte valores monetários para extenso em português", () => {
    expect(currencyToExtensivePtBr(0)).toBe("zero reais");
    expect(currencyToExtensivePtBr(1)).toBe("um real");
    expect(currencyToExtensivePtBr(1500.5)).toBe("mil e quinhentos reais e cinquenta centavos");
    expect(currencyToExtensivePtBr(2345.01)).toBe(
      "dois mil, trezentos e quarenta e cinco reais e um centavo",
    );
  });

  it("mascara CPF e e-mail conforme LGPD para exibição pública", () => {
    expect(maskCpfForPublic("12345678900")).toBe("***.456.789-**");
    expect(maskCpfForPublic("123.456.789-00")).toBe("***.456.789-**");
    expect(maskEmailForPublic("maria.silva@empresa.com.br")).toBe("ma*********@empresa.com.br");
  });

  it("resolve nós contractVariable, variáveis inline, condicionais e tabelas dinâmicas", () => {
    const ctx = buildSampleRenderContext();
    ctx.flags.possui_multa = false;

    const doc: TiptapDocJson = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Cliente: " },
            { type: "contractVariable", attrs: { key: "cliente.nome", label: "Nome" } },
            { type: "text", text: " — Valor: {{contrato.valor}}" },
          ],
        },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "{{#se possui_multa}}Tem multa{{/se}}" },
            { type: "text", text: "{{#se possui_ativos}}Com equipamentos{{/se}}" },
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "contractVariable", attrs: { key: "tabela.ativos_comodato" } }],
        },
      ],
    };

    const resolved = resolveTiptapDocWithContext(doc, ctx);
    const html = renderTiptapDocToSafeHtml(resolved);

    expect(html).toContain("Comércio Exemplo Ltda.");
    expect(html).toContain("R$ 1.850,00");
    expect(html).not.toContain("Tem multa");
    expect(html).toContain("Com equipamentos");
    expect(html).toContain("<table>");
    expect(html).toContain("SN-2026-0001");
  });

  it("escapa HTML malicioso na renderização segura", () => {
    const doc: TiptapDocJson = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: '<script>alert("xss")</script>' }],
        },
      ],
    };
    const html = renderTiptapDocToSafeHtml(doc);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});
