import "server-only";

import PDFDocument from "pdfkit";

import {
  INDEPENDENT_AUDIT_STEPS,
  LEGAL_FAQ,
  LEGAL_PILLARS,
  LEGAL_TRANSPARENCY_NOTE,
  LEGAL_VALIDITY_DOCUMENT_META,
  TECHNICAL_SAFEGUARDS,
} from "@/lib/contract-legal-validity";

const BRAND_NAVY = "#003366";
const BRAND_PRIMARY = "#1976d2";
const BRAND_SKY_BG = "#eef5fc";
const BRAND_TEXT = "#212121";
const BRAND_MUTED = "#555555";
const BRAND_BORDER = "#d1d5db";
const BRAND_BG_SOFT = "#f4f7fb";
const BRAND_SUCCESS = "#1b5e20";
const BRAND_SUCCESS_BG = "#e8f5e9";

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight: number, bottomMargin = 64) {
  const usableBottom = doc.page.height - bottomMargin;
  if (doc.y + neededHeight > usableBottom) {
    doc.addPage();
    doc.y = 54;
  }
}

function drawSectionHeading(doc: PDFKit.PDFDocument, numberLabel: string, title: string) {
  ensureSpace(doc, 42);
  const startX = 48;
  const contentWidth = doc.page.width - 96;
  const y = doc.y + 4;

  doc.save();
  doc.roundedRect(startX, y, 22, 18, 3).fill(BRAND_PRIMARY);
  doc
    .fillColor("#ffffff")
    .font("Helvetica-Bold")
    .fontSize(9.5)
    .text(numberLabel, startX, y + 4, { width: 22, align: "center" });

  doc
    .fillColor(BRAND_NAVY)
    .font("Helvetica-Bold")
    .fontSize(12.5)
    .text(title, startX + 30, y + 2, { width: contentWidth - 30 });

  doc
    .moveTo(startX, y + 22)
    .lineTo(startX + contentWidth, y + 22)
    .lineWidth(0.75)
    .strokeColor(BRAND_BORDER)
    .stroke();
  doc.restore();

  doc.y = y + 30;
}

/**
 * Gera o PDF institucional oficial explicando a validade jurídica, base legal brasileira
 * e salvaguardas técnicas da Assinatura Eletrônica do Fácila ERP, pronto para ser enviado
 * a clientes, signatários e departamentos jurídicos.
 */
export async function generateLegalValidityGuidePdf(options?: {
  appUrl?: string;
  platformCertificateCn?: string | null;
  tsaProviderLabel?: string | null;
}): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 48, bottom: 54, left: 48, right: 48 },
      bufferPages: true,
      info: {
        Title: LEGAL_VALIDITY_DOCUMENT_META.title,
        Author: "Fácila ERP",
        Subject: "Conformidade Legal e Segurança Criptográfica da Assinatura Eletrônica",
        Creator: "Fácila ERP",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));

    const pageWidth = doc.page.width;
    const startX = 48;
    const contentWidth = pageWidth - 96;
    const appUrl = (options?.appUrl || "https://app.facila.com.br").replace(/\/+$/, "");

    // --- Cabeçalho Institucional (faixa Navy) ---
    doc.save();
    doc.rect(0, 0, pageWidth, 118).fill(BRAND_NAVY);
    doc
      .fillColor("#93c5fd")
      .font("Helvetica-Bold")
      .fontSize(8.5)
      .text("FÁCILA ERP  ·  DOCUMENTAÇÃO TÉCNICO-JURÍDICA OFICIAL", startX, 24, {
        width: contentWidth,
      });

    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(17)
      .text(LEGAL_VALIDITY_DOCUMENT_META.title, startX, 41, {
        width: contentWidth,
      });

    doc
      .fillColor("#dbeafe")
      .font("Helvetica")
      .fontSize(9.5)
      .text(LEGAL_VALIDITY_DOCUMENT_META.subtitle, startX, 86, {
        width: contentWidth,
      });
    doc.restore();

    doc.y = 132;

    // --- Caixa de apresentação ---
    const introHeight = doc.heightOfString(LEGAL_VALIDITY_DOCUMENT_META.intro, {
      width: contentWidth - 24,
      lineGap: 2.5,
    });
    const boxHeight = introHeight + 22;
    doc.save();
    doc.roundedRect(startX, doc.y, contentWidth, boxHeight, 6).fillAndStroke(BRAND_SKY_BG, "#bfdbfe");
    doc
      .fillColor(BRAND_TEXT)
      .font("Helvetica")
      .fontSize(9.5)
      .text(LEGAL_VALIDITY_DOCUMENT_META.intro, startX + 12, doc.y + 11, {
        width: contentWidth - 24,
        align: "justify",
        lineGap: 2.5,
      });
    doc.restore();
    doc.y += boxHeight + 12;

    // --- Status ativo da plataforma (quando PAdES/TSA configurados) ---
    if (options?.platformCertificateCn || options?.tsaProviderLabel) {
      const statusLines: string[] = [];
      if (options.platformCertificateCn) {
        statusLines.push(
          `• Selo Criptográfico PAdES (ICP-Brasil A1 Institucional) ativo: ${options.platformCertificateCn}`,
        );
      }
      if (options.tsaProviderLabel) {
        statusLines.push(
          `• Carimbo do Tempo Oficial RFC 3161 (ACT) ativo: ${options.tsaProviderLabel}`,
        );
      }
      const statusText = statusLines.join("\n");
      const stHeight = doc.heightOfString(statusText, { width: contentWidth - 24, lineGap: 2 }) + 26;
      ensureSpace(doc, stHeight + 10);
      doc.save();
      doc
        .roundedRect(startX, doc.y, contentWidth, stHeight, 5)
        .fillAndStroke(BRAND_SUCCESS_BG, "#a5d6a7");
      doc
        .fillColor(BRAND_SUCCESS)
        .font("Helvetica-Bold")
        .fontSize(8.5)
        .text("CAMADAS CRIPTOGRÁFICAS ADICIONAIS ATIVAS NESTE AMBIENTE", startX + 12, doc.y + 8, {
          width: contentWidth - 24,
        });
      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(8.5)
        .text(statusText, startX + 12, doc.y + 20, {
          width: contentWidth - 24,
          lineGap: 2,
        });
      doc.restore();
      doc.y += stHeight + 12;
    }

    // --- Seção 1: Fundamentação Legal Brasileira ---
    drawSectionHeading(doc, "1", "Fundamentação Legal no Brasil");

    for (const pillar of LEGAL_PILLARS) {
      doc.font("Helvetica").fontSize(8.8);
      const summaryH = doc.heightOfString(pillar.summary, {
        width: contentWidth - 22,
        lineGap: 2,
      });
      const complyH = doc.heightOfString(`Como o Fácila atende: ${pillar.howFacilaComplies}`, {
        width: contentWidth - 22,
        lineGap: 2,
      });
      const cardH = 38 + summaryH + complyH + 14;
      ensureSpace(doc, cardH + 8);

      const topY = doc.y;
      doc.save();
      doc.roundedRect(startX, topY, contentWidth, cardH, 5).fillAndStroke("#ffffff", BRAND_BORDER);
      doc.rect(startX, topY, 4, cardH).fill(BRAND_PRIMARY);

      doc
        .fillColor(BRAND_PRIMARY)
        .font("Helvetica-Bold")
        .fontSize(8.5)
        .text(pillar.law.toUpperCase(), startX + 14, topY + 9, { width: contentWidth - 24 });

      doc
        .fillColor(BRAND_NAVY)
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(pillar.title, startX + 14, topY + 21, { width: contentWidth - 24 });

      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(8.8)
        .text(pillar.summary, startX + 14, topY + 36, {
          width: contentWidth - 24,
          align: "justify",
          lineGap: 2,
        });

      const complyY = topY + 36 + summaryH + 6;
      doc
        .fillColor(BRAND_NAVY)
        .font("Helvetica-Bold")
        .fontSize(8.5)
        .text("Como o Fácila atende: ", startX + 14, complyY, {
          width: contentWidth - 24,
          continued: true,
        })
        .fillColor(BRAND_MUTED)
        .font("Helvetica")
        .text(pillar.howFacilaComplies, {
          width: contentWidth - 24,
          align: "justify",
          lineGap: 2,
        });
      doc.restore();

      doc.y = topY + cardH + 8;
    }

    // --- Seção 2: Mecanismos Técnicos e Criptográficos ---
    drawSectionHeading(doc, "2", "Arquitetura Técnica de Prova e Integridade");

    for (const item of TECHNICAL_SAFEGUARDS) {
      doc.font("Helvetica").fontSize(8.8);
      const descH = doc.heightOfString(item.description, {
        width: contentWidth - 20,
        lineGap: 2,
      });
      const blockH = 26 + descH + 10;
      ensureSpace(doc, blockH + 6);

      const topY = doc.y;
      doc.save();
      doc
        .roundedRect(startX, topY, contentWidth, blockH, 5)
        .fillAndStroke(BRAND_BG_SOFT, BRAND_BORDER);

      doc
        .fillColor(BRAND_NAVY)
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(item.title, startX + 10, topY + 8, { width: contentWidth - 150 });

      doc
        .fillColor(BRAND_PRIMARY)
        .font("Helvetica-Bold")
        .fontSize(7.5)
        .text(item.badge.toUpperCase(), startX + contentWidth - 140, topY + 9, {
          width: 130,
          align: "right",
        });

      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(8.7)
        .text(item.description, startX + 10, topY + 23, {
          width: contentWidth - 20,
          align: "justify",
          lineGap: 2,
        });
      doc.restore();

      doc.y = topY + blockH + 7;
    }

    // --- Seção 3: Como Auditar um Documento de Forma Independente ---
    drawSectionHeading(doc, "3", "Como Qualquer Terceiro Pode Auditar um Documento");

    for (const step of INDEPENDENT_AUDIT_STEPS) {
      doc.font("Helvetica").fontSize(8.8);
      const descH = doc.heightOfString(step.description, {
        width: contentWidth - 36,
        lineGap: 2,
      });
      const rowH = Math.max(36, 18 + descH + 8);
      ensureSpace(doc, rowH + 6);

      const topY = doc.y;
      doc.save();
      doc.circle(startX + 12, topY + 12, 10).fill(BRAND_NAVY);
      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(step.step, startX + 2, topY + 8, { width: 20, align: "center" });

      doc
        .fillColor(BRAND_NAVY)
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(step.title, startX + 30, topY + 2, { width: contentWidth - 32 });

      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(8.8)
        .text(step.description, startX + 30, topY + 16, {
          width: contentWidth - 32,
          align: "justify",
          lineGap: 2,
        });
      doc.restore();

      doc.y = topY + rowH + 4;
    }

    // Box com URL do validador público
    ensureSpace(doc, 38);
    doc.save();
    doc
      .roundedRect(startX, doc.y, contentWidth, 28, 4)
      .fillAndStroke(BRAND_SKY_BG, "#bfdbfe");
    doc
      .fillColor(BRAND_NAVY)
      .font("Helvetica-Bold")
      .fontSize(8.8)
      .text(`Portal Público de Verificação: ${appUrl}/verificar`, startX + 12, doc.y + 9, {
        width: contentWidth - 24,
      });
    doc.restore();
    doc.y += 38;

    // --- Seção 4: Perguntas Frequentes ---
    drawSectionHeading(doc, "4", "Perguntas Frequentes (Clientes e Departamentos Jurídicos)");

    for (const faq of LEGAL_FAQ) {
      doc.font("Helvetica").fontSize(8.7);
      const ansH = doc.heightOfString(faq.answer, { width: contentWidth - 16, lineGap: 2 });
      const faqH = 18 + ansH + 10;
      ensureSpace(doc, faqH + 6);

      const topY = doc.y;
      doc.save();
      doc
        .fillColor(BRAND_NAVY)
        .font("Helvetica-Bold")
        .fontSize(9.2)
        .text(`• ${faq.question}`, startX, topY, { width: contentWidth });

      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(8.7)
        .text(faq.answer, startX + 10, topY + 15, {
          width: contentWidth - 10,
          align: "justify",
          lineGap: 2,
        });
      doc.restore();

      doc.y = topY + faqH + 4;
    }

    // --- Nota de transparência ---
    doc.font("Helvetica").fontSize(8);
    const noteH =
      doc.heightOfString(LEGAL_TRANSPARENCY_NOTE, { width: contentWidth - 20, lineGap: 1.8 }) + 18;
    ensureSpace(doc, noteH + 12);
    doc.save();
    doc
      .roundedRect(startX, doc.y + 4, contentWidth, noteH, 5)
      .fillAndStroke(BRAND_BG_SOFT, BRAND_BORDER);
    doc
      .fillColor(BRAND_MUTED)
      .font("Helvetica")
      .fontSize(8)
      .text(LEGAL_TRANSPARENCY_NOTE, startX + 10, doc.y + 13, {
        width: contentWidth - 20,
        align: "justify",
        lineGap: 1.8,
      });
    doc.restore();

    // --- Rodapé paginado em todas as páginas ---
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    const generatedAt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(new Date());

    for (let i = 0; i < totalPages; i += 1) {
      doc.switchToPage(range.start + i);
      const footerY = doc.page.height - 34;
      doc.save();
      doc
        .moveTo(startX, footerY - 6)
        .lineTo(startX + contentWidth, footerY - 6)
        .lineWidth(0.5)
        .strokeColor(BRAND_BORDER)
        .stroke();

      doc
        .fillColor(BRAND_MUTED)
        .font("Helvetica")
        .fontSize(7.5)
        .text(
          `Fácila ERP · Declaração Técnica e Base Legal da Assinatura Eletrônica (${LEGAL_VALIDITY_DOCUMENT_META.version} · Emitido em ${generatedAt})`,
          startX,
          footerY,
          { width: contentWidth - 80, lineBreak: false },
        );

      doc
        .fillColor(BRAND_MUTED)
        .font("Helvetica")
        .fontSize(7.5)
        .text(`Página ${i + 1} de ${totalPages}`, startX + contentWidth - 80, footerY, {
          width: 80,
          align: "right",
          lineBreak: false,
        });
      doc.restore();
    }

    doc.end();
  });
}
