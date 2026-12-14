import "server-only";

import { PDFDocument as PdfLibDocument } from "pdf-lib";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";

import { maskCpfForPublic } from "@/lib/contract-variables";
import { CONTRACT_SIGNER_ROLE_LABELS, type ContractSignerRole } from "@/schemas/contract-document-signers";
import type { TemplatePageSettings, TiptapDocJson } from "@/server/db/schema/contract-templates";

const BRAND_NAVY = "#003366";
const BRAND_PRIMARY = "#1976d2";
const BRAND_TEXT = "#212121";
const BRAND_MUTED = "#555555";
const BRAND_BORDER = "#d1d5db";
const BRAND_BG_SOFT = "#f4f7fb";
const BRAND_SUCCESS = "#1b5e20";
const BRAND_SUCCESS_BG = "#e8f5e9";

type InlineSegment = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
};

function extractInlineSegments(content?: Array<Record<string, unknown>>): InlineSegment[] {
  if (!Array.isArray(content)) return [];
  const segs: InlineSegment[] = [];

  for (const node of content) {
    if (node.type === "hardBreak") {
      segs.push({ text: "\n", bold: false, italic: false, underline: false });
      continue;
    }
    if (node.type === "contractVariable") {
      const attrs = (node.attrs ?? {}) as { key?: string; label?: string };
      segs.push({
        text: `{{${attrs.label || attrs.key || ""}}}`,
        bold: true,
        italic: false,
        underline: false,
      });
      continue;
    }
    if (node.type === "text" && typeof node.text === "string") {
      const marks = Array.isArray(node.marks)
        ? (node.marks as Array<{ type: string }>).map((m) => m.type)
        : [];
      segs.push({
        text: node.text,
        bold: marks.includes("bold"),
        italic: marks.includes("italic"),
        underline: marks.includes("underline"),
      });
    }
  }
  return segs;
}

function resolveFont(bold: boolean, italic: boolean): string {
  if (bold && italic) return "Helvetica-BoldOblique";
  if (bold) return "Helvetica-Bold";
  if (italic) return "Helvetica-Oblique";
  return "Helvetica";
}

function extractPlainTextFromNode(node: Record<string, unknown>): string {
  if (node.type === "text" && typeof node.text === "string") return node.text;
  if (node.type === "hardBreak") return "\n";
  if (Array.isArray(node.content)) {
    return (node.content as Array<Record<string, unknown>>)
      .map(extractPlainTextFromNode)
      .join("");
  }
  return "";
}

function getAlignment(attrs: Record<string, unknown> | undefined): "left" | "center" | "right" | "justify" {
  const a = attrs?.textAlign;
  if (a === "center" || a === "right" || a === "justify") return a;
  return "left";
}

function renderSegments(
  doc: PDFKit.PDFDocument,
  segments: InlineSegment[],
  options: {
    x: number;
    width: number;
    fontSize: number;
    align: "left" | "center" | "right" | "justify";
    color?: string;
    lineGap?: number;
  },
) {
  if (segments.length === 0) {
    doc.moveDown(0.45);
    return;
  }

  doc.fillColor(options.color ?? BRAND_TEXT).fontSize(options.fontSize);

  const fullText = segments.map((s) => s.text).join("");
  if (fullText.trim().length === 0) {
    doc.moveDown(0.45);
    return;
  }

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const isFirst = i === 0;
    const isLast = i === segments.length - 1;
    doc.font(resolveFont(seg.bold, seg.italic));
    const textOpts: PDFKit.Mixins.TextOptions = {
      width: options.width,
      align: options.align,
      underline: seg.underline,
      lineGap: options.lineGap ?? 2.5,
      continued: !isLast,
    };
    if (isFirst) {
      doc.text(seg.text, options.x, doc.y, textOpts);
    } else {
      doc.text(seg.text, textOpts);
    }
  }
}

function ensureSpace(doc: PDFKit.PDFDocument, neededHeight: number, topMargin: number) {
  const bottomLimit = doc.page.height - 72;
  if (doc.y + neededHeight > bottomLimit) {
    doc.addPage();
    doc.y = topMargin;
  }
}

function renderTable(
  doc: PDFKit.PDFDocument,
  tableNode: Record<string, unknown>,
  leftMargin: number,
  contentWidth: number,
  topMargin: number,
) {
  const rows = Array.isArray(tableNode.content)
    ? (tableNode.content as Array<Record<string, unknown>>)
    : [];
  if (rows.length === 0) return;

  const firstCells = Array.isArray(rows[0]?.content)
    ? (rows[0]!.content as Array<Record<string, unknown>>)
    : [];
  const colCount = Math.max(1, firstCells.length);
  const colWidth = contentWidth / colCount;
  const cellPadX = 6;
  const cellPadY = 5;

  doc.moveDown(0.3);

  for (const row of rows) {
    const cells = Array.isArray(row.content)
      ? (row.content as Array<Record<string, unknown>>)
      : [];
    const isHeader = cells.some((c) => c.type === "tableHeader");

    const cellTexts = cells.map((cell) => {
      const paragraphs = Array.isArray(cell.content)
        ? (cell.content as Array<Record<string, unknown>>)
        : [];
      return paragraphs.map(extractPlainTextFromNode).join("\n").trim();
    });

    // Calcula altura necessária da linha
    doc.font(isHeader ? "Helvetica-Bold" : "Helvetica").fontSize(8.5);
    let rowHeight = 20;
    for (let i = 0; i < cellTexts.length; i += 1) {
      const h = doc.heightOfString(cellTexts[i] || " ", {
        width: colWidth - cellPadX * 2,
        lineGap: 1.5,
      });
      rowHeight = Math.max(rowHeight, h + cellPadY * 2);
    }

    ensureSpace(doc, rowHeight + 4, topMargin);
    const startY = doc.y;

    if (isHeader) {
      doc.rect(leftMargin, startY, contentWidth, rowHeight).fill("#eef4fb");
    }

    for (let i = 0; i < colCount; i += 1) {
      const cellX = leftMargin + i * colWidth;
      doc
        .rect(cellX, startY, colWidth, rowHeight)
        .strokeColor(BRAND_BORDER)
        .lineWidth(0.5)
        .stroke();

      const cellNode = cells[i];
      const firstChild =
        cellNode && Array.isArray(cellNode.content)
          ? (cellNode.content[0] as Record<string, unknown> | undefined)
          : undefined;
      const cellAlign = getAlignment(firstChild?.attrs as Record<string, unknown> | undefined);

      doc
        .fillColor(isHeader ? BRAND_NAVY : BRAND_TEXT)
        .font(isHeader ? "Helvetica-Bold" : "Helvetica")
        .fontSize(8.5)
        .text(cellTexts[i] ?? "", cellX + cellPadX, startY + cellPadY, {
          width: colWidth - cellPadX * 2,
          align: cellAlign,
          lineGap: 1.5,
        });
    }

    doc.y = startY + rowHeight;
  }

  doc.moveDown(0.6);
}

function renderBlocks(
  doc: PDFKit.PDFDocument,
  nodes: Array<Record<string, unknown>>,
  leftMargin: number,
  contentWidth: number,
  topMargin: number,
) {
  for (const node of nodes) {
    const type = String(node.type ?? "");
    const attrs = (node.attrs ?? {}) as Record<string, unknown>;
    const content = Array.isArray(node.content)
      ? (node.content as Array<Record<string, unknown>>)
      : [];

    switch (type) {
      case "heading": {
        const level = Number(attrs.level ?? 2);
        const fontSize = level === 1 ? 14 : level === 2 ? 11.5 : 10.5;
        ensureSpace(doc, 42, topMargin);
        doc.moveDown(level === 1 ? 0.2 : 0.55);
        const segs = extractInlineSegments(content).map((s) => ({ ...s, bold: true }));
        renderSegments(doc, segs, {
          x: leftMargin,
          width: contentWidth,
          fontSize,
          align: getAlignment(attrs),
          color: BRAND_NAVY,
          lineGap: 2,
        });
        doc.moveDown(level === 1 ? 0.5 : 0.25);
        break;
      }
      case "paragraph": {
        ensureSpace(doc, 22, topMargin);
        const segs = extractInlineSegments(content);
        renderSegments(doc, segs, {
          x: leftMargin,
          width: contentWidth,
          fontSize: 9.8,
          align: getAlignment(attrs),
          color: BRAND_TEXT,
          lineGap: 2.8,
        });
        doc.moveDown(0.35);
        break;
      }
      case "bulletList":
      case "orderedList": {
        let index = 1;
        for (const item of content) {
          const itemBlocks = Array.isArray(item.content)
            ? (item.content as Array<Record<string, unknown>>)
            : [];
          const marker = type === "orderedList" ? `${index}.` : "•";
          index += 1;

          for (let bIdx = 0; bIdx < itemBlocks.length; bIdx += 1) {
            const block = itemBlocks[bIdx]!;
            ensureSpace(doc, 20, topMargin);
            const yBefore = doc.y;
            if (bIdx === 0) {
              doc
                .fillColor(BRAND_NAVY)
                .font("Helvetica-Bold")
                .fontSize(9.5)
                .text(marker, leftMargin + 4, yBefore, { width: 16 });
            }
            const segs = extractInlineSegments(
              Array.isArray(block.content)
                ? (block.content as Array<Record<string, unknown>>)
                : [],
            );
            doc.y = yBefore;
            renderSegments(doc, segs, {
              x: leftMargin + 20,
              width: contentWidth - 20,
              fontSize: 9.6,
              align: "justify",
              color: BRAND_TEXT,
              lineGap: 2.5,
            });
            doc.moveDown(0.2);
          }
        }
        doc.moveDown(0.25);
        break;
      }
      case "blockquote": {
        ensureSpace(doc, 32, topMargin);
        const startY = doc.y;
        const innerNodes = content;
        renderBlocks(doc, innerNodes, leftMargin + 14, contentWidth - 18, topMargin);
        const endY = doc.y;
        doc
          .moveTo(leftMargin + 4, startY)
          .lineTo(leftMargin + 4, Math.max(startY + 12, endY - 4))
          .strokeColor(BRAND_PRIMARY)
          .lineWidth(2)
          .stroke();
        doc.moveDown(0.25);
        break;
      }
      case "horizontalRule": {
        ensureSpace(doc, 16, topMargin);
        doc
          .moveTo(leftMargin, doc.y + 4)
          .lineTo(leftMargin + contentWidth, doc.y + 4)
          .strokeColor(BRAND_BORDER)
          .lineWidth(0.7)
          .stroke();
        doc.y += 12;
        break;
      }
      case "table": {
        renderTable(doc, node, leftMargin, contentWidth, topMargin);
        break;
      }
      default:
        break;
    }
  }
}

export async function renderContractContentPdfBuffer(params: {
  title: string;
  code: string;
  verificationCode?: string | null;
  companyName: string;
  companySubtitle?: string | null;
  contentJson: TiptapDocJson;
  pageSettings?: TemplatePageSettings | null;
  isDraftWatermark?: boolean;
}): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const leftMargin = 50;
    const topMargin = 86;
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: topMargin, bottom: 64, left: leftMargin, right: leftMargin },
      bufferPages: true,
      info: {
        Title: `${params.code} — ${params.title}`,
        Author: params.companyName,
        Creator: "Fácila ERP — Gestão de Contratos",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const contentWidth = doc.page.width - leftMargin * 2;
    const nodes = Array.isArray(params.contentJson.content) ? params.contentJson.content : [];

    doc.y = topMargin;
    renderBlocks(doc, nodes, leftMargin, contentWidth, topMargin);

    // Pinta cabeçalho, rodapé e marca d'água em todas as páginas geradas
    const range = doc.bufferedPageRange();
    const totalPages = range.count;
    const showHeader = params.pageSettings?.showHeader !== false;
    const showFooter = params.pageSettings?.showFooter !== false;
    const showPageNumbers = params.pageSettings?.showPageNumbers !== false;

    for (let i = 0; i < totalPages; i += 1) {
      doc.switchToPage(range.start + i);
      // Zera temporariamente margens top/bottom para evitar auto-paginação em branco ao pintar cabeçalho/rodapé
      const prevTopMargin = doc.page.margins.top;
      const prevBottomMargin = doc.page.margins.bottom;
      doc.page.margins.top = 0;
      doc.page.margins.bottom = 0;

      if (params.isDraftWatermark) {
        doc.save();
        doc.rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] });
        doc
          .fillColor("#e2e8f0")
          .opacity(0.45)
          .font("Helvetica-Bold")
          .fontSize(54)
          .text("MINUTA — RASCUNHO", 40, doc.page.height / 2 - 30, {
            width: doc.page.width - 80,
            align: "center",
            lineBreak: false,
          });
        doc.restore();
        doc.opacity(1);
      }

      if (showHeader) {
        doc.rect(0, 0, doc.page.width, 58).fill(BRAND_NAVY);
        doc.rect(0, 58, doc.page.width, 3).fill(BRAND_PRIMARY);
        doc
          .fillColor("#ffffff")
          .font("Helvetica-Bold")
          .fontSize(12)
          .text(params.companyName, leftMargin, 16, {
            width: contentWidth - 140,
            lineBreak: false,
            ellipsis: true,
          });
        const subtitle = params.pageSettings?.headerSubtitle || params.companySubtitle || params.title;
        doc
          .fillColor("#b3e5fc")
          .font("Helvetica")
          .fontSize(8)
          .text(subtitle, leftMargin, 34, {
            width: contentWidth - 140,
            lineBreak: false,
            ellipsis: true,
          });

        doc
          .fillColor("#ffffff")
          .font("Helvetica-Bold")
          .fontSize(10)
          .text(params.code, doc.page.width - leftMargin - 135, 18, {
            width: 135,
            align: "right",
            lineBreak: false,
          });
        if (params.verificationCode) {
          doc
            .fillColor("#b3e5fc")
            .font("Helvetica")
            .fontSize(7.5)
            .text(`Cód.: ${params.verificationCode}`, doc.page.width - leftMargin - 135, 34, {
              width: 135,
              align: "right",
              lineBreak: false,
            });
        }
      }

      if (showFooter) {
        const footerY = doc.page.height - 46;
        doc
          .moveTo(leftMargin, footerY - 6)
          .lineTo(doc.page.width - leftMargin, footerY - 6)
          .strokeColor(BRAND_BORDER)
          .lineWidth(0.5)
          .stroke();

        const footerLeft =
          params.pageSettings?.footerText ||
          (params.verificationCode
            ? `Fácila ERP · Autenticidade verificável pelo código ${params.verificationCode}`
            : `Documento gerado via Fácila ERP · ${params.code}`);

        doc
          .fillColor(BRAND_MUTED)
          .font("Helvetica")
          .fontSize(7.5)
          .text(footerLeft, leftMargin, footerY, {
            width: contentWidth - 90,
            lineBreak: false,
            ellipsis: true,
          });

        if (showPageNumbers) {
          doc.text(`Página ${i + 1} de ${totalPages}`, doc.page.width - leftMargin - 85, footerY, {
            width: 85,
            align: "right",
            lineBreak: false,
          });
        }
      }

      doc.page.margins.top = prevTopMargin;
      doc.page.margins.bottom = prevBottomMargin;
    }

    doc.end();
  });
}

// --- Folha de Evidências / Certificado de Assinaturas Eletrônicas ---

export type SignatureCertificateSigner = {
  name: string;
  email: string;
  role: ContractSignerRole;
  roleLabel: string | null;
  documentCpf: string | null;
  companyName: string | null;
  signedAt: Date;
  signedIp: string | null;
  signedUserAgent: string | null;
  signatureType: "drawn" | "typed" | "certificate_a1" | null;
  signatureDisplayText: string | null;
  signatureImageBuffer?: Buffer | null;
  geolocationLabel?: string | null;
  otpVerifiedAt: Date | null;
  authMethod?: string | null;
  hasKycEvidence?: boolean;
};

export type SignatureCertificateEvent = {
  occurredAt: Date;
  actorLabel: string | null;
  summary: string;
  ipAddress: string | null;
  eventHash: string;
};

function fmtDateTimeBrt(dt: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "medium",
    timeZone: "America/Sao_Paulo",
  }).format(dt);
}

export async function renderSignatureCertificatePdfBuffer(params: {
  code: string;
  title: string;
  companyName: string;
  companyDocument?: string | null;
  verificationCode: string;
  verificationUrl: string;
  originalSha256: string;
  completedAt: Date;
  signers: SignatureCertificateSigner[];
  events: SignatureCertificateEvent[];
}): Promise<Buffer> {
  const qrBuffer = await QRCode.toBuffer(params.verificationUrl, {
    width: 110,
    margin: 1,
    color: { dark: BRAND_NAVY, light: "#ffffff" },
  });

  return new Promise<Buffer>((resolve, reject) => {
    const leftMargin = 44;
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 44, bottom: 48, left: leftMargin, right: leftMargin },
      bufferPages: true,
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const contentWidth = doc.page.width - leftMargin * 2;

    // Banner superior
    doc.rect(0, 0, doc.page.width, 76).fill(BRAND_NAVY);
    doc.rect(0, 76, doc.page.width, 3).fill(BRAND_PRIMARY);
    doc
      .fillColor("#b3e5fc")
      .font("Helvetica-Bold")
      .fontSize(8)
      .text("FÁCILA ERP · CERTIFICADO DE ASSINATURA ELETRÔNICA", leftMargin, 16);
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(14)
      .text("Relatório de Evidências e Integridade", leftMargin, 30, { width: contentWidth - 130 });
    doc
      .fillColor("#e2e8f0")
      .font("Helvetica")
      .fontSize(8.5)
      .text(`${params.code} · ${params.title}`, leftMargin, 50, { width: contentWidth - 130 });

    // QR Code à direita no bloco de metadados
    const metaY = 92;
    doc.rect(leftMargin, metaY, contentWidth, 96).fill(BRAND_BG_SOFT).strokeColor(BRAND_BORDER).stroke();

    doc.image(qrBuffer, leftMargin + contentWidth - 88, metaY + 8, { width: 78, height: 78 });

    doc
      .fillColor(BRAND_SUCCESS)
      .font("Helvetica-Bold")
      .fontSize(9.5)
      .text("DOCUMENTO ASSINADO E ÍNTEGRO", leftMargin + 12, metaY + 10);
    doc
      .fillColor(BRAND_TEXT)
      .font("Helvetica")
      .fontSize(8.2)
      .text(
        `Emissor: ${params.companyName}${params.companyDocument ? ` (${params.companyDocument})` : ""}`,
        leftMargin + 12,
        metaY + 25,
        { width: contentWidth - 112 },
      )
      .text(
        `Concluído em: ${fmtDateTimeBrt(params.completedAt)} (Horário de Brasília / UTC ${params.completedAt.toISOString()})`,
        leftMargin + 12,
        metaY + 38,
        { width: contentWidth - 112 },
      )
      .text(`Código de verificação: ${params.verificationCode}`, leftMargin + 12, metaY + 51, {
        width: contentWidth - 112,
      })
      .font("Courier")
      .fontSize(7.2)
      .fillColor(BRAND_MUTED)
      .text(`SHA-256 original: ${params.originalSha256}`, leftMargin + 12, metaY + 65, {
        width: contentWidth - 112,
      })
      .font("Helvetica")
      .fontSize(7.5)
      .fillColor(BRAND_PRIMARY)
      .text(`Validar online: ${params.verificationUrl}`, leftMargin + 12, metaY + 79, {
        width: contentWidth - 112,
      });

    doc.y = metaY + 110;

    // Signatários
    doc
      .fillColor(BRAND_NAVY)
      .font("Helvetica-Bold")
      .fontSize(11)
      .text("1. Signatários e Assinaturas Coletadas", leftMargin);
    doc.moveDown(0.4);

    for (const signer of params.signers) {
      if (doc.y > doc.page.height - 150) {
        doc.addPage();
        doc.y = 48;
      }

      const cardY = doc.y;
      const cardH = signer.hasKycEvidence ? 98 : 88;
      doc.rect(leftMargin, cardY, contentWidth, cardH).fill("#ffffff").strokeColor(BRAND_BORDER).stroke();

      // Box visual da assinatura (esquerda)
      const sigBoxX = leftMargin + 10;
      const sigBoxY = cardY + 10;
      const sigBoxW = 148;
      const sigBoxH = 54;
      doc.rect(sigBoxX, sigBoxY, sigBoxW, sigBoxH).fill("#f8fafc").strokeColor("#cbd5e1").stroke();

      if (signer.signatureImageBuffer) {
        try {
          doc.image(signer.signatureImageBuffer, sigBoxX + 6, sigBoxY + 4, {
            fit: [sigBoxW - 12, sigBoxH - 8],
            align: "center",
            valign: "center",
          });
        } catch {
          doc
            .fillColor(BRAND_NAVY)
            .font("Helvetica-Oblique")
            .fontSize(12)
            .text(signer.signatureDisplayText || signer.name, sigBoxX + 6, sigBoxY + 18, {
              width: sigBoxW - 12,
              align: "center",
            });
        }
      } else {
        doc
          .fillColor(BRAND_NAVY)
          .font("Times-Italic")
          .fontSize(14)
          .text(signer.signatureDisplayText || signer.name, sigBoxX + 6, sigBoxY + 17, {
            width: sigBoxW - 12,
            align: "center",
          });
      }

      doc
        .fillColor(BRAND_SUCCESS)
        .font("Helvetica-Bold")
        .fontSize(7)
        .text("ASSINADO ELETRONICAMENTE", sigBoxX, sigBoxY + sigBoxH + 5, {
          width: sigBoxW,
          align: "center",
        });

      // Evidências do signatário (direita)
      const infoX = sigBoxX + sigBoxW + 14;
      const infoW = contentWidth - sigBoxW - 34;
      const roleDesc = signer.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[signer.role] || "Signatário";

      doc
        .fillColor(BRAND_NAVY)
        .font("Helvetica-Bold")
        .fontSize(9.5)
        .text(`${signer.name} (${roleDesc})`, infoX, cardY + 10, { width: infoW });

      const authDesc =
        signer.authMethod === "company_user_a1"
          ? "Usuário autenticado ERP (Contratada)"
          : signer.hasKycEvidence
            ? "E-mail + OTP 6 dígitos + Selfie e Documento RG/CNH (AES-256-GCM)"
            : `E-mail + Código OTP 6 dígitos${signer.otpVerifiedAt ? " (validado)" : ""}`;

      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(8)
        .text(
          `CPF: ${maskCpfForPublic(signer.documentCpf)}   •   E-mail: ${signer.email}`,
          infoX,
          cardY + 24,
          { width: infoW },
        )
        .text(`Assinado em: ${fmtDateTimeBrt(signer.signedAt)} (BRT) · ${authDesc}`, infoX, cardY + 37, {
          width: infoW,
        })
        .text(
          `Endereço IP: ${signer.signedIp || "N/D"}${
            signer.geolocationLabel ? `   •   Geolocalização: ${signer.geolocationLabel}` : ""
          }`,
          infoX,
          cardY + 50,
          { width: infoW },
        )
        .fillColor(BRAND_MUTED)
        .fontSize(7.2)
        .text(
          `Dispositivo / Agente: ${(signer.signedUserAgent || "N/D").slice(0, 120)}`,
          infoX,
          cardY + 63,
          { width: infoW },
        );

      if (signer.hasKycEvidence) {
        doc
          .fillColor(BRAND_SUCCESS)
          .font("Helvetica-Bold")
          .fontSize(7.2)
          .text(
            "✓ Evidência KYC reforçada (Selfie + Documento oficial) arquivada sob criptografia AES-256-GCM (LGPD).",
            infoX,
            cardY + 77,
            { width: infoW },
          );
      }

      doc.y = cardY + cardH + 8;
    }

    // Trilha de Auditoria (Hash Chain)
    doc.moveDown(0.5);
    if (doc.y > doc.page.height - 140) {
      doc.addPage();
      doc.y = 48;
    }

    doc
      .fillColor(BRAND_NAVY)
      .font("Helvetica-Bold")
      .fontSize(11)
      .text("2. Trilha de Auditoria Cronológica (Encadeamento SHA-256)", leftMargin);
    doc.moveDown(0.35);

    const visibleEvents = params.events.slice(-20);
    for (const evt of visibleEvents) {
      if (doc.y > doc.page.height - 86) {
        doc.addPage();
        doc.y = 48;
      }
      const lineY = doc.y;
      doc
        .fillColor(BRAND_MUTED)
        .font("Helvetica-Bold")
        .fontSize(7.5)
        .text(fmtDateTimeBrt(evt.occurredAt), leftMargin, lineY, { width: 96 });
      doc
        .fillColor(BRAND_TEXT)
        .font("Helvetica")
        .fontSize(7.8)
        .text(
          `${evt.summary}${evt.ipAddress ? ` [IP: ${evt.ipAddress}]` : ""}`,
          leftMargin + 100,
          lineY,
          { width: contentWidth - 100 },
        );
      doc
        .fillColor("#94a3b8")
        .font("Courier")
        .fontSize(6.5)
        .text(`Hash do evento: ${evt.eventHash}`, leftMargin + 100, doc.y + 1, {
          width: contentWidth - 100,
        });
      doc.y += 5;
    }

    // Base Legal
    doc.moveDown(0.6);
    if (doc.y > doc.page.height - 90) {
      doc.addPage();
      doc.y = 48;
    }

    const legalY = doc.y;
    doc.rect(leftMargin, legalY, contentWidth, 56).fill(BRAND_SUCCESS_BG).strokeColor("#a5d6a7").stroke();
    doc
      .fillColor(BRAND_SUCCESS)
      .font("Helvetica-Bold")
      .fontSize(8.2)
      .text("VALIDADE JURÍDICA E INTEGRIDADE", leftMargin + 10, legalY + 8);
    doc
      .fillColor(BRAND_TEXT)
      .font("Helvetica")
      .fontSize(7.4)
      .text(
        "Este documento foi formalizado por meio de Assinatura Eletrônica Avançada via plataforma independente Fácila ERP, com confirmação multifator (OTP), trilha de auditoria imutável encadeada por SHA-256 e verificação pública de integridade, em conformidade com a MP nº 2.200-2/2001 (art. 10, § 2º), Lei nº 14.063/2020 e Lei nº 14.620/2023 (art. 784, § 4º do Código de Processo Civil — título executivo extrajudicial dispensado de testemunhas).",
        leftMargin + 10,
        legalY + 20,
        { width: contentWidth - 20, lineGap: 1.5 },
      );

    doc.end();
  });
}

/**
 * Mescla o PDF original congelado (gerado por modelo OU PDF externo enviado pelo usuário)
 * com a Folha de Evidências / Certificado de Assinaturas usando pdf-lib.
 */
export async function mergePdfWithSignatureCertificate(
  originalPdfBuffer: Buffer,
  certificatePdfBuffer: Buffer,
): Promise<Buffer> {
  const merged = await PdfLibDocument.create();
  const [originalDoc, certDoc] = await Promise.all([
    PdfLibDocument.load(originalPdfBuffer, { ignoreEncryption: true }),
    PdfLibDocument.load(certificatePdfBuffer),
  ]);

  const originalPages = await merged.copyPages(originalDoc, originalDoc.getPageIndices());
  for (const page of originalPages) {
    merged.addPage(page);
  }

  const certPages = await merged.copyPages(certDoc, certDoc.getPageIndices());
  for (const page of certPages) {
    merged.addPage(page);
  }

  const saved = await merged.save();
  return Buffer.from(saved);
}
