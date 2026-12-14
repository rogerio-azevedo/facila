import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CONTRACT_STARTER_TEMPLATES } from "@/lib/contract-starter-templates";
import { buildSampleRenderContext, resolveTiptapDocWithContext } from "@/lib/contract-variables";
import {
  mergePdfWithSignatureCertificate,
  renderContractContentPdfBuffer,
  renderSignatureCertificatePdfBuffer,
} from "@/server/contracts/document-pdf";

describe("contract document PDF & certificate", () => {
  it("gera PDF válido de um modelo inicial e mescla com o Certificado de Assinaturas", async () => {
    const starter = CONTRACT_STARTER_TEMPLATES[0]!;
    const ctx = buildSampleRenderContext();
    const resolvedDoc = resolveTiptapDocWithContext(starter.contentJson, ctx);

    const originalPdf = await renderContractContentPdfBuffer({
      title: starter.name,
      code: "CTR-2026-0001",
      verificationCode: "FCL-ABCD-2345-WXYZ",
      companyName: ctx.company.legalName!,
      contentJson: resolvedDoc,
      pageSettings: starter.pageSettingsJson,
      isDraftWatermark: false,
    });

    expect(originalPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(originalPdf.length).toBeGreaterThan(2000);

    const certPdf = await renderSignatureCertificatePdfBuffer({
      code: "CTR-2026-0001",
      title: starter.name,
      companyName: ctx.company.legalName!,
      companyDocument: ctx.company.document,
      verificationCode: "FCL-ABCD-2345-WXYZ",
      verificationUrl: "https://facila.app/verificar/FCL-ABCD-2345-WXYZ",
      originalSha256: "a".repeat(64),
      completedAt: new Date("2026-12-13T18:00:00Z"),
      signers: [
        {
          name: "Mariana Silva",
          email: "mariana@cliente.com.br",
          role: "client",
          roleLabel: "Contratante",
          documentCpf: "12345678900",
          companyName: "Exemplo Ltda",
          signedAt: new Date("2026-12-13T18:00:00Z"),
          signedIp: "187.45.10.22",
          signedUserAgent: "Mozilla/5.0",
          signatureType: "typed",
          signatureDisplayText: "Mariana Silva",
          otpVerifiedAt: new Date("2026-12-13T17:58:00Z"),
        },
      ],
      events: [
        {
          occurredAt: new Date("2026-12-13T18:00:00Z"),
          actorLabel: "Mariana Silva",
          summary: "Assinou eletronicamente o documento.",
          ipAddress: "187.45.10.22",
          eventHash: "b".repeat(64),
        },
      ],
    });

    expect(certPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const merged = await mergePdfWithSignatureCertificate(originalPdf, certPdf);
    const [origLoaded, certLoaded, mergedLoaded] = await Promise.all([
      PDFDocument.load(originalPdf),
      PDFDocument.load(certPdf),
      PDFDocument.load(merged),
    ]);

    expect(mergedLoaded.getPageCount()).toBe(
      origLoaded.getPageCount() + certLoaded.getPageCount(),
    );
  });

  it("não cria páginas em branco ao pintar cabeçalho, rodapé e marca d'água", async () => {
    const shortPdf = await renderContractContentPdfBuffer({
      title: "Termo Curto",
      code: "CTR-2026-0002",
      verificationCode: "FCL-1111-2222-3333",
      companyName: "Empresa Teste Ltda",
      contentJson: {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1, textAlign: "center" },
            content: [{ type: "text", text: "TERMO SIMPLES" }],
          },
          {
            type: "paragraph",
            content: [{ type: "text", text: "Apenas um parágrafo curto para validar paginação exata." }],
          },
        ],
      },
      pageSettings: { showHeader: true, showFooter: true, showPageNumbers: true },
      isDraftWatermark: true,
    });

    const loaded = await PDFDocument.load(shortPdf);
    expect(loaded.getPageCount()).toBe(1);
  });
});
