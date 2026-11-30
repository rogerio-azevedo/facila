import "server-only";

import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { NFSe } from "open-nfse";

export const DANFSE_TEMPLATE_VERSION = "v2";

export interface GenerateDanfseOptions {
  ambiente?: "producao" | "homologacao";
  observacoes?: string;
  logoPath?: string;
  canceled?: boolean;
  cancelReason?: string;
  canceledAt?: Date | string;
  emitMunicipalRegistration?: string;
  tomadorMunicipalityLabel?: string;
}

export function buildDanfseStorageFilename(canceled = false): string {
  return canceled
    ? `danfse_${DANFSE_TEMPLATE_VERSION}_canceled.pdf`
    : `danfse_${DANFSE_TEMPLATE_VERSION}.pdf`;
}

export function buildDanfseDownloadFilename(params: {
  nfseNumber?: string | number | null;
  accessKey?: string | null;
}): string {
  const safeNum = String(params.nfseNumber ?? "nfse").replace(/[^a-zA-Z0-9_-]/g, "");
  const safeKey = (params.accessKey ?? "").replace(/[^a-zA-Z0-9_-]/g, "");
  return safeKey ? `NFS-e_${safeNum}_${safeKey}.pdf` : `NFS-e_${safeNum}.pdf`;
}

// Facila Brand Palette (synced with src/app/globals.css)
const BRAND_NAVY = "#003366";
const BRAND_PRIMARY = "#1976d2";
const BRAND_GLOW = "#64b5ff";
const TEXT_DARK = "#1d2732";
const TEXT_MUTED = "#647383";
const BORDER_LIGHT = "#dfe5eb";
const BG_SURFACE = "#ffffff";
const BG_SOFT = "#f7f9fb";
const BG_HEADER = "#eef3f8";

// Semantic Badges
const AUTH_BG = "#e6f4f1";
const AUTH_TEXT = "#00695c";
const AUTH_DOT = "#00897b";
const AUTH_BORDER = "#a7f3d0";

const HOMOLOG_BG = "#fef3c7";
const HOMOLOG_TEXT = "#b45309";
const HOMOLOG_DOT = "#d97706";
const HOMOLOG_BORDER = "#fde68a";

const CANCEL_BG = "#fef2f2";
const CANCEL_TEXT = "#b91c1c";
const CANCEL_DOT = "#dc2626";
const CANCEL_BORDER = "#fecaca";

type FontFamily = {
  regular: string;
  semiBold: string;
  bold: string;
};

function registerBrandFonts(doc: PDFKit.PDFDocument): FontFamily {
  const fontsDir = path.join(process.cwd(), "src", "assets", "fonts");
  const regularPath = path.join(fontsDir, "Geist-Regular.ttf");
  const semiBoldPath = path.join(fontsDir, "Geist-SemiBold.ttf");
  const boldPath = path.join(fontsDir, "Geist-Bold.ttf");

  try {
    if (
      fs.existsSync(regularPath) &&
      fs.existsSync(semiBoldPath) &&
      fs.existsSync(boldPath)
    ) {
      doc.registerFont("FacilaRegular", regularPath);
      doc.registerFont("FacilaSemiBold", semiBoldPath);
      doc.registerFont("FacilaBold", boldPath);
      return {
        regular: "FacilaRegular",
        semiBold: "FacilaSemiBold",
        bold: "FacilaBold",
      };
    }
  } catch {
    // Fallback para fontes padrão do PDFKit
  }

  return {
    regular: "Helvetica",
    semiBold: "Helvetica-Bold",
    bold: "Helvetica-Bold",
  };
}

function formatChave(chave: string): string {
  return chave.replace(/(\d{4})/g, "$1 ").trim();
}

function formatCnpjCpf(value?: string): string {
  if (!value) return "—";
  const digits = value.replace(/\D/g, "");
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  return value;
}

function formatCep(cep?: string): string {
  if (!cep) return "—";
  const digits = cep.replace(/\D/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return cep;
}

function formatPhone(phone?: string): string {
  if (!phone) return "—";
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return phone;
}

function formatCurrency(val?: number): string {
  if (val === undefined || val === null || Number.isNaN(val)) return "—";
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

function formatDateTime(dateInput?: string | Date): string {
  if (!dateInput) return "—";
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (Number.isNaN(d.getTime())) return String(dateInput);
    return d.toLocaleString("pt-BR", {
      timeZone: "America/Cuiaba",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return String(dateInput);
  }
}

function formatCompetence(dateInput?: string | Date): string {
  if (!dateInput) return "—";
  if (typeof dateInput === "string") {
    const isoDate = /^(\d{4})-(\d{2})(?:-\d{2})?/.exec(dateInput.trim());
    if (isoDate) {
      return `${isoDate[2]}/${isoDate[1]}`;
    }
  }
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    if (Number.isNaN(d.getTime())) return String(dateInput);
    const month = String(d.getUTCMonth() + 1).padStart(2, "0");
    const year = d.getUTCFullYear();
    return `${month}/${year}`;
  } catch {
    return String(dateInput);
  }
}

function resolveRegimeTributario(opSimpNac?: string, regApTribSN?: string): string {
  if (opSimpNac === "1") return "Regime Normal (Não optante pelo Simples)";
  if (opSimpNac === "2") return "Simples Nacional — MEI";
  if (opSimpNac === "3") {
    if (regApTribSN === "1") return "Simples Nacional (ME/EPP) — DAS único";
    if (regApTribSN === "2") return "Simples Nacional (ME/EPP) — ISS por fora";
    return "Optante pelo Simples Nacional (ME/EPP)";
  }
  return "Optante pelo Simples Nacional";
}

function drawSectionCard(
  doc: PDFKit.PDFDocument,
  fonts: FontFamily,
  params: {
    x: number;
    y: number;
    width: number;
    height: number;
    title: string;
    rightLabel?: string;
  },
): number {
  const { x, y, width, height, title, rightLabel } = params;
  const radius = 5;
  const headerH = 19;

  // Fundo branco do card com cantos arredondados
  doc.save();
  doc.roundedRect(x, y, width, height, radius).clip();
  doc.rect(x, y, width, height).fill(BG_SURFACE);
  doc.rect(x, y, width, headerH).fill(BG_HEADER);

  // Acento vertical Facila Primary antes do título da seção
  doc.roundedRect(x + 9, y + 5, 2.5, 9, 1.25).fill(BRAND_PRIMARY);

  // Linha divisória abaixo do cabeçalho da seção
  doc
    .moveTo(x, y + headerH)
    .lineTo(x + width, y + headerH)
    .strokeColor(BORDER_LIGHT)
    .lineWidth(0.6)
    .stroke();
  doc.restore();

  // Borda externa contínua sobre os cantos arredondados
  doc
    .roundedRect(x, y, width, height, radius)
    .strokeColor(BORDER_LIGHT)
    .lineWidth(0.75)
    .stroke();

  doc
    .fillColor(BRAND_NAVY)
    .font(fonts.semiBold)
    .fontSize(6.8)
    .text(title, x + 16, y + 5.5, { lineBreak: false });

  if (rightLabel) {
    doc
      .fillColor(TEXT_MUTED)
      .font(fonts.regular)
      .fontSize(6.8)
      .text(rightLabel, x + width - 190, y + 5.5, {
        width: 180,
        align: "right",
        lineBreak: false,
      });
  }

  return y + headerH;
}

function drawLabeledValue(
  doc: PDFKit.PDFDocument,
  fonts: FontFamily,
  params: {
    x: number;
    y: number;
    width: number;
    label: string;
    value: string;
    boldValue?: boolean;
    valueSize?: number;
    valueColor?: string;
    align?: "left" | "right" | "center";
  },
) {
  const {
    x,
    y,
    width,
    label,
    value,
    boldValue = false,
    valueSize = 8,
    valueColor = TEXT_DARK,
    align = "left",
  } = params;

  doc
    .fillColor(TEXT_MUTED)
    .font(fonts.semiBold)
    .fontSize(5.8)
    .text(label, x, y, { width, align, lineBreak: false });

  doc
    .fillColor(valueColor)
    .font(boldValue ? fonts.semiBold : fonts.regular)
    .fontSize(valueSize)
    .text(value, x, y + 8.5, { width, align });
}

function drawWatermark(
  doc: PDFKit.PDFDocument,
  fonts: FontFamily,
  label: string,
  color: string,
  fontSize = 44,
) {
  doc.save();
  doc.translate(595.28 / 2, 841.89 / 2);
  doc.rotate(-34);
  doc
    .fillColor(color)
    .fillOpacity(0.07)
    .font(fonts.bold)
    .fontSize(fontSize)
    .text(label, -300, -fontSize / 2, { width: 600, align: "center" });
  doc.restore();
}

/**
 * Gerador executivo de DANFS-e (Padrão Nacional) com identidade Facila.
 */
export async function generateModernDanfse(
  nfse: NFSe,
  options?: GenerateDanfseOptions,
): Promise<Buffer> {
  const inf = nfse.infNFSe;
  const dps = inf.DPS.infDPS;
  const emit = inf.emit;
  const toma = dps.toma;
  const serv = dps.serv;
  const valores = inf.valores;
  const dpsValores = dps.valores;

  const isHomolog =
    options?.ambiente === "homologacao" || String(dps.tpAmb) === "2";
  const isCanceled = Boolean(options?.canceled);

  const urlConsulta = isHomolog
    ? `https://hom.nfse.gov.br/consultapublica/?chave=${inf.chaveAcesso}`
    : `https://www.nfse.gov.br/consultapublica/?chave=${inf.chaveAcesso}`;

  const qrPng = await QRCode.toBuffer(urlConsulta, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 240,
    color: { dark: "#003366", light: "#ffffff" },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: 22, bottom: 22, left: 28, right: 28 },
      info: {
        Title: `DANFS-e ${inf.nNFSe || "NFS-e"} - ${inf.chaveAcesso}`,
        Author: "Facila",
        Subject: "Documento Auxiliar da NFS-e — Padrão Nacional",
      },
      bufferPages: true,
    });

    const fonts = registerBrandFonts(doc);
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    try {
      const pageWidth = 539; // 595.28 - 28*2
      const startX = 28;
      let currentY = 22;

      // -----------------------------------------------------------------------
      // Faixa superior (Navy + Primary Facila)
      // -----------------------------------------------------------------------
      doc.save();
      doc.roundedRect(startX, currentY, pageWidth, 4.5, 2).clip();
      doc.rect(startX, currentY, pageWidth * 0.74, 4.5).fill(BRAND_NAVY);
      doc.rect(startX + pageWidth * 0.74, currentY, pageWidth * 0.26, 4.5).fill(BRAND_PRIMARY);
      doc.restore();
      currentY += 10;

      // -----------------------------------------------------------------------
      // Cabeçalho institucional + Status / Numeração
      // -----------------------------------------------------------------------
      const headerHeight = 72;
      doc
        .roundedRect(startX, currentY, pageWidth, headerHeight, 5)
        .fillAndStroke(BG_SURFACE, BORDER_LIGHT);

      let titleX = startX + 14;
      if (options?.logoPath && fs.existsSync(options.logoPath)) {
        try {
          doc.image(options.logoPath, startX + 14, currentY + 18, {
            fit: [96, 36],
            valign: "center",
          });
          titleX = startX + 122;
        } catch {
          titleX = startX + 14;
        }
      }

      doc
        .fillColor(BRAND_NAVY)
        .font(fonts.bold)
        .fontSize(17.5)
        .text("DANFS-e", titleX, currentY + 10, { lineBreak: false });

      doc
        .fillColor(TEXT_DARK)
        .font(fonts.semiBold)
        .fontSize(8.8)
        .text(
          "Documento Auxiliar da Nota Fiscal de Serviço Eletrônica",
          titleX,
          currentY + 32,
          { width: 325, lineBreak: false },
        );

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.regular)
        .fontSize(7.2)
        .text(
          "Padrão Nacional • Ambiente de Dados Nacional (ADN — Receita Federal)",
          titleX,
          currentY + 46,
          { width: 325, lineBreak: false },
        );

      // Coluna direita: Badge de status + Número + DPS/Série
      const rightColW = 166;
      const rightColX = startX + pageWidth - rightColW - 12;

      const badge = isCanceled
        ? {
            bg: CANCEL_BG,
            border: CANCEL_BORDER,
            dot: CANCEL_DOT,
            text: CANCEL_TEXT,
            label: "NFS-e CANCELADA",
          }
        : isHomolog
          ? {
              bg: HOMOLOG_BG,
              border: HOMOLOG_BORDER,
              dot: HOMOLOG_DOT,
              text: HOMOLOG_TEXT,
              label: "HOMOLOGAÇÃO",
            }
          : {
              bg: AUTH_BG,
              border: AUTH_BORDER,
              dot: AUTH_DOT,
              text: AUTH_TEXT,
              label: "NFS-e AUTORIZADA",
            };

      const badgeY = currentY + 9;
      doc
        .roundedRect(rightColX, badgeY, rightColW, 18, 9)
        .fillAndStroke(badge.bg, badge.border);

      doc.circle(rightColX + 13, badgeY + 9, 2.8).fill(badge.dot);

      doc
        .fillColor(badge.text)
        .font(fonts.bold)
        .fontSize(7.5)
        .text(badge.label, rightColX + 21, badgeY + 4.5, {
          width: rightColW - 26,
          align: "left",
          lineBreak: false,
        });

      doc
        .fillColor(BRAND_NAVY)
        .font(fonts.bold)
        .fontSize(13.5)
        .text(`NFS-e Nº ${inf.nNFSe}`, rightColX, currentY + 32, {
          width: rightColW,
          align: "right",
          lineBreak: false,
        });

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.regular)
        .fontSize(7.6)
        .text(`DPS Nº ${dps.nDPS} • Série ${dps.serie}`, rightColX, currentY + 50, {
          width: rightColW,
          align: "right",
          lineBreak: false,
        });

      currentY += headerHeight + 7;

      // -----------------------------------------------------------------------
      // Chave de Acesso + Metadados de Emissão / Competência / Protocolo
      // -----------------------------------------------------------------------
      const chaveCardHeight = 64;
      doc
        .roundedRect(startX, currentY, pageWidth, chaveCardHeight, 5)
        .fillAndStroke(BG_SOFT, BORDER_LIGHT);

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.semiBold)
        .fontSize(6)
        .text("CHAVE DE ACESSO PARA CONSULTA DE AUTENTICIDADE", startX + 12, currentY + 7);

      doc
        .fillColor(BRAND_NAVY)
        .font(fonts.bold)
        .fontSize(9.5)
        .text(formatChave(inf.chaveAcesso), startX + 12, currentY + 17, {
          width: pageWidth - 24,
          characterSpacing: 0.25,
          lineBreak: false,
        });

      const metaDividerY = currentY + 33;
      doc
        .moveTo(startX + 12, metaDividerY)
        .lineTo(startX + pageWidth - 12, metaDividerY)
        .strokeColor(BORDER_LIGHT)
        .lineWidth(0.5)
        .stroke();

      const metaY = metaDividerY + 6;
      const metaInnerW = pageWidth - 24;
      const metaCols = [
        { label: "DATA E HORA DE EMISSÃO", value: formatDateTime(dps.dhEmi ?? inf.dhProc), w: metaInnerW * 0.34 },
        { label: "COMPETÊNCIA", value: formatCompetence(dps.dCompet), w: metaInnerW * 0.2 },
        { label: "PROTOCOLO DF-e", value: inf.nDFSe || "—", w: metaInnerW * 0.26 },
        { label: "AMBIENTE", value: isHomolog ? "Homologação" : "Produção", w: metaInnerW * 0.2 },
      ];

      let metaX = startX + 12;
      metaCols.forEach((col, index) => {
        if (index > 0) {
          doc
            .moveTo(metaX - 6, metaY)
            .lineTo(metaX - 6, metaY + 19)
            .strokeColor(BORDER_LIGHT)
            .lineWidth(0.5)
            .stroke();
        }
        drawLabeledValue(doc, fonts, {
          x: metaX,
          y: metaY,
          width: col.w - 8,
          label: col.label,
          value: col.value,
          boldValue: index === 1,
          valueSize: 7.8,
        });
        metaX += col.w;
      });

      currentY += chaveCardHeight + 7;

      // -----------------------------------------------------------------------
      // Prestador de Serviços (Emitente)
      // -----------------------------------------------------------------------
      const emitCnpj =
        "CNPJ" in emit.identificador
          ? emit.identificador.CNPJ
          : "CPF" in emit.identificador
            ? emit.identificador.CPF
            : "";
      const emitEnd = emit.enderNac;
      const emitLogradouro = `${emitEnd.xLgr}, ${emitEnd.nro}${emitEnd.xCpl ? ` — ${emitEnd.xCpl}` : ""}`;
      const emitBairroMun = [
        emitEnd.xBairro,
        `${inf.xLocEmi || "—"} - ${emitEnd.UF}`,
        `CEP: ${formatCep(emitEnd.CEP)}`,
      ]
        .filter(Boolean)
        .join(" • ");
      const emitContato = [
        emit.email ? `E-mail: ${emit.email}` : null,
        emit.fone ? `Tel: ${formatPhone(emit.fone)}` : null,
      ]
        .filter(Boolean)
        .join(" • ");
      const regimeDesc = resolveRegimeTributario(
        dps.prest.regTrib.opSimpNac,
        dps.prest.regTrib.regApTribSN,
      );

      const splitOffset = 316;
      const leftW = splitOffset - 22;
      const rightX = startX + splitOffset + 12;
      const rightW = pageWidth - splitOffset - 24;

      doc.font(fonts.bold).fontSize(9.2);
      const emitNameH = Math.min(26, Math.max(13, doc.heightOfString(emit.xNome, { width: leftW })));
      const emitExtraH = Math.max(0, emitNameH - 13);
      const prestadorHeight = 86 + emitExtraH;
      const emitBodyY = drawSectionCard(doc, fonts, {
        x: startX,
        y: currentY,
        width: pageWidth,
        height: prestadorHeight,
        title: "PRESTADOR DE SERVIÇOS (EMITENTE)",
      });

      // Divisória vertical sutil
      doc
        .moveTo(startX + splitOffset, emitBodyY + 7)
        .lineTo(startX + splitOffset, currentY + prestadorHeight - 7)
        .strokeColor(BORDER_LIGHT)
        .lineWidth(0.5)
        .stroke();

      const eY = emitBodyY + 8;
      doc
        .fillColor(TEXT_DARK)
        .font(fonts.bold)
        .fontSize(9.2)
        .text(emit.xNome, startX + 12, eY, { width: leftW, height: emitNameH + 2 });

      const emitAddrY = eY + emitNameH + 3;
      doc
        .fillColor(TEXT_DARK)
        .font(fonts.regular)
        .fontSize(7.6)
        .text(emitLogradouro, startX + 12, emitAddrY, { width: leftW });

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.regular)
        .fontSize(7.2)
        .text(emitBairroMun, startX + 12, emitAddrY + 12, { width: leftW });

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.regular)
        .fontSize(7.2)
        .text(emitContato || "—", startX + 12, emitAddrY + 25, { width: leftW });

      // Coluna direita do Prestador: CNPJ / IM lado a lado + Regime abaixo
      drawLabeledValue(doc, fonts, {
        x: rightX,
        y: eY,
        width: rightW * 0.52,
        label: "CNPJ / CPF",
        value: formatCnpjCpf(emitCnpj),
        boldValue: true,
        valueSize: 7.8,
      });

      drawLabeledValue(doc, fonts, {
        x: rightX + rightW * 0.54,
        y: eY,
        width: rightW * 0.46,
        label: "INSC. MUNICIPAL",
        value: emit.IM || options?.emitMunicipalRegistration || "Isento / N/A",
        valueSize: 7.6,
      });

      drawLabeledValue(doc, fonts, {
        x: rightX,
        y: eY + 27,
        width: rightW,
        label: "REGIME TRIBUTÁRIO",
        value: regimeDesc,
        valueSize: 7.4,
      });

      currentY += prestadorHeight + 7;

      // -----------------------------------------------------------------------
      // Tomador de Serviços (Destinatário)
      // -----------------------------------------------------------------------
      let tomaNameH = 13;
      if (toma) {
        doc.font(fonts.bold).fontSize(9.2);
        tomaNameH = Math.min(
          26,
          Math.max(13, doc.heightOfString(toma.xNome || "Não informado", { width: leftW })),
        );
      }
      const tomaExtraH = Math.max(0, tomaNameH - 13);
      const tomadorHeight = toma ? 74 + tomaExtraH : 48;
      const tomaBodyY = drawSectionCard(doc, fonts, {
        x: startX,
        y: currentY,
        width: pageWidth,
        height: tomadorHeight,
        title: "TOMADOR DE SERVIÇOS (DESTINATÁRIO)",
      });

      const tY = tomaBodyY + 8;

      if (!toma) {
        doc
          .fillColor(TEXT_MUTED)
          .font(fonts.regular)
          .fontSize(8)
          .text("Tomador não identificado (Consumidor Final).", startX + 12, tY + 4);
      } else {
        const tomaCnpjCpf =
          "CNPJ" in toma.identificador
            ? toma.identificador.CNPJ
            : "CPF" in toma.identificador
              ? toma.identificador.CPF
              : "NIF" in toma.identificador
                ? toma.identificador.NIF
                : toma.identificador.cNaoNIF;

        doc
          .moveTo(startX + splitOffset, tomaBodyY + 7)
          .lineTo(startX + splitOffset, currentY + tomadorHeight - 7)
          .strokeColor(BORDER_LIGHT)
          .lineWidth(0.5)
          .stroke();

        doc
          .fillColor(TEXT_DARK)
          .font(fonts.bold)
          .fontSize(9.2)
          .text(toma.xNome || "Não informado", startX + 12, tY, {
            width: leftW,
            height: tomaNameH + 2,
          });

        if (toma.end) {
          const end = toma.end;
          const tomaLogradouro = `${end.xLgr}, ${end.nro}${end.xCpl ? ` — ${end.xCpl}` : ""}`;
          const isNac = "endNac" in end.localidade;
          const tomaCep = isNac ? formatCep(end.localidade.endNac.CEP) : "Exterior";
          const tomaBairroCep = [
            end.xBairro,
            isNac ? options?.tomadorMunicipalityLabel : null,
            `CEP: ${tomaCep}`,
          ]
            .filter(Boolean)
            .join(" • ");
          const tomaAddrY = tY + tomaNameH + 3;

          doc
            .fillColor(TEXT_DARK)
            .font(fonts.regular)
            .fontSize(7.6)
            .text(tomaLogradouro, startX + 12, tomaAddrY, { width: leftW });

          doc
            .fillColor(TEXT_MUTED)
            .font(fonts.regular)
            .fontSize(7.2)
            .text(tomaBairroCep, startX + 12, tomaAddrY + 12, { width: leftW });
        }

        drawLabeledValue(doc, fonts, {
          x: rightX,
          y: tY,
          width: toma.IM ? rightW * 0.56 : rightW,
          label: "CNPJ / CPF",
          value: formatCnpjCpf(tomaCnpjCpf),
          boldValue: true,
          valueSize: 7.8,
        });

        if (toma.IM) {
          drawLabeledValue(doc, fonts, {
            x: rightX + rightW * 0.58,
            y: tY,
            width: rightW * 0.42,
            label: "INSC. MUNICIPAL",
            value: toma.IM,
            valueSize: 7.6,
          });
        }

        const tomaContato = [
          toma.email || null,
          toma.fone ? formatPhone(toma.fone) : null,
        ]
          .filter(Boolean)
          .join(" • ");

        if (tomaContato) {
          drawLabeledValue(doc, fonts, {
            x: rightX,
            y: tY + 25,
            width: rightW,
            label: "CONTATO",
            value: tomaContato,
            valueSize: 7.2,
            valueColor: TEXT_MUTED,
          });
        }
      }

      currentY += tomadorHeight + 7;

      // -----------------------------------------------------------------------
      // Discriminação dos Serviços Prestados (Altura Dinâmica)
      // -----------------------------------------------------------------------
      const descText = serv.cServ.xDescServ || "—";
      doc.font(fonts.regular).fontSize(8.4);
      const measuredDescH = doc.heightOfString(descText, {
        width: pageWidth - 24,
        lineGap: 2.5,
      });
      const descHeight = Math.min(145, Math.max(42, measuredDescH + 10));
      const hasTribDesc = Boolean(inf.xTribNac);
      const servHeaderMetaH = hasTribDesc ? 42 : 30;
      const servBoxHeight = 19 + servHeaderMetaH + descHeight + 12;

      const servBodyY = drawSectionCard(doc, fonts, {
        x: startX,
        y: currentY,
        width: pageWidth,
        height: servBoxHeight,
        title: "DISCRIMINAÇÃO DOS SERVIÇOS PRESTADOS",
      });

      const sY = servBodyY + 7;
      const servColW = (pageWidth - 24) / 4;

      const cTribNac = serv.cServ.cTribNac;
      const cNbs = serv.cServ.cNBS || "—";
      const localPrest = inf.xLocPrestacao || inf.xLocIncid || "—";
      const localIncid = inf.xLocIncid || inf.xLocPrestacao || "—";

      drawLabeledValue(doc, fonts, {
        x: startX + 12,
        y: sY,
        width: servColW - 6,
        label: "TRIB. NACIONAL",
        value: cTribNac,
        boldValue: true,
        valueSize: 7.8,
      });
      drawLabeledValue(doc, fonts, {
        x: startX + 12 + servColW,
        y: sY,
        width: servColW - 6,
        label: "CÓDIGO NBS",
        value: cNbs,
        valueSize: 7.8,
      });
      drawLabeledValue(doc, fonts, {
        x: startX + 12 + servColW * 2,
        y: sY,
        width: servColW - 6,
        label: "LOCAL DA PRESTAÇÃO",
        value: localPrest,
        valueSize: 7.8,
      });
      drawLabeledValue(doc, fonts, {
        x: startX + 12 + servColW * 3,
        y: sY,
        width: servColW - 6,
        label: "INCIDÊNCIA DO ISS",
        value: localIncid,
        valueSize: 7.8,
      });

      if (hasTribDesc && inf.xTribNac) {
        doc
          .fillColor(TEXT_MUTED)
          .font(fonts.regular)
          .fontSize(6.8)
          .text(`Classificação: ${inf.xTribNac}`, startX + 12, sY + 23, {
            width: pageWidth - 24,
            height: 11,
            ellipsis: true,
          });
      }

      const servDividerY = servBodyY + servHeaderMetaH + 4;
      doc
        .moveTo(startX + 12, servDividerY)
        .lineTo(startX + pageWidth - 12, servDividerY)
        .strokeColor(BORDER_LIGHT)
        .lineWidth(0.5)
        .stroke();

      doc
        .fillColor(TEXT_DARK)
        .font(fonts.regular)
        .fontSize(8.4)
        .text(descText, startX + 12, servDividerY + 8, {
          width: pageWidth - 24,
          height: descHeight,
          lineGap: 2.5,
        });

      currentY += servBoxHeight + 7;

      // -----------------------------------------------------------------------
      // Valores do Serviço e Quadro Tributário
      // -----------------------------------------------------------------------
      const vServ = dpsValores.vServPrest.vServ;
      const vBc = valores.vBC ?? vServ;
      const pAliq = valores.pAliqAplic ?? dpsValores.trib?.tribMun?.pAliq;
      const vIss = valores.vISSQN;
      const vRet = valores.vTotalRet;
      const vLiq = valores.vLiq ?? vServ;
      const vDescIncond = dpsValores.vDescCondIncond?.vDescIncond;

      const fed = dpsValores.trib?.tribFed;
      const fedParts: string[] = [];
      if (vDescIncond && vDescIncond > 0) fedParts.push(`Desc. incond.: R$ ${formatCurrency(vDescIncond)}`);
      if (fed?.vRetIRRF && fed.vRetIRRF > 0) fedParts.push(`IRRF: R$ ${formatCurrency(fed.vRetIRRF)}`);
      if (fed?.vRetCSLL && fed.vRetCSLL > 0) fedParts.push(`CSLL: R$ ${formatCurrency(fed.vRetCSLL)}`);
      if (fed?.vRetCP && fed.vRetCP > 0) fedParts.push(`INSS/CP: R$ ${formatCurrency(fed.vRetCP)}`);
      if (fed?.piscofins?.vPis && fed.piscofins.vPis > 0) fedParts.push(`PIS: R$ ${formatCurrency(fed.piscofins.vPis)}`);
      if (fed?.piscofins?.vCofins && fed.piscofins.vCofins > 0) fedParts.push(`COFINS: R$ ${formatCurrency(fed.piscofins.vCofins)}`);

      const extraTaxRowH = fedParts.length > 0 ? 15 : 0;
      const valoresBoxHeight = 96 + extraTaxRowH;

      const valBodyY = drawSectionCard(doc, fonts, {
        x: startX,
        y: currentY,
        width: pageWidth,
        height: valoresBoxHeight,
        title: "VALORES DO SERVIÇO E QUADRO TRIBUTÁRIO",
      });

      const vY = valBodyY + 9;
      const valColW = (pageWidth - 24) / 5;
      const metrics = [
        { label: "VALOR DO SERVIÇO", value: `R$ ${formatCurrency(vServ)}`, bold: true },
        { label: "BASE DE CÁLCULO", value: `R$ ${formatCurrency(vBc)}`, bold: false },
        {
          label: "ALÍQUOTA ISSQN",
          value:
            pAliq !== undefined
              ? `${formatCurrency(pAliq)}%`
              : dps.prest.regTrib.opSimpNac === "1"
                ? "—"
                : "Isento / Simples",
          bold: false,
        },
        {
          label: "VALOR DO ISSQN",
          value: vIss !== undefined ? `R$ ${formatCurrency(vIss)}` : "R$ 0,00",
          bold: false,
        },
        {
          label: "RETENÇÕES",
          value: vRet !== undefined ? `R$ ${formatCurrency(vRet)}` : "R$ 0,00",
          bold: false,
        },
      ];

      metrics.forEach((metric, index) => {
        drawLabeledValue(doc, fonts, {
          x: startX + 12 + valColW * index,
          y: vY,
          width: valColW - 6,
          label: metric.label,
          value: metric.value,
          boldValue: metric.bold,
          valueSize: 8.6,
        });
      });

      if (fedParts.length > 0) {
        doc
          .fillColor(TEXT_MUTED)
          .font(fonts.regular)
          .fontSize(7)
          .text(`Detalhamento: ${fedParts.join(" • ")}`, startX + 12, vY + 25, {
            width: pageWidth - 24,
            lineBreak: false,
          });
      }

      // Faixa de destaque: Valor Líquido a Pagar
      const liquidY = vY + 28 + extraTaxRowH;
      const liquidH = 31;
      const liquidW = pageWidth - 24;

      doc.save();
      doc.roundedRect(startX + 12, liquidY, liquidW, liquidH, 5).clip();
      doc.rect(startX + 12, liquidY, liquidW, liquidH).fill(BRAND_NAVY);
      doc.rect(startX + 12, liquidY, 4.5, liquidH).fill(BRAND_GLOW);
      doc.restore();

      doc
        .fillColor("#ffffff")
        .font(fonts.semiBold)
        .fontSize(8.2)
        .text("VALOR LÍQUIDO A PAGAR", startX + 26, liquidY + 10.5, { lineBreak: false });

      doc
        .fillColor("#ffffff")
        .font(fonts.bold)
        .fontSize(14)
        .text(`R$ ${formatCurrency(vLiq)}`, startX + pageWidth - 220, liquidY + 7, {
          width: 196,
          align: "right",
          lineBreak: false,
        });

      currentY += valoresBoxHeight + 7;

      // -----------------------------------------------------------------------
      // Informações Fiscais Complementares (Altura Dinâmica + Regime Correto)
      // -----------------------------------------------------------------------
      const totTrib = dpsValores.trib?.totTrib as
        | {
            pTotTribSN?: number;
            pTotTrib?: { pTotTribFed?: number; pTotTribEst?: number; pTotTribMun?: number };
            vTotTrib?: { vTotTribFed?: number; vTotTribEst?: number; vTotTribMun?: number };
          }
        | undefined;

      const notesParts: string[] = [];
      if (typeof totTrib?.pTotTribSN === "number") {
        const pct = totTrib.pTotTribSN;
        notesParts.push(
          `Tributos aproximados (Lei 12.741/2012): ${formatCurrency(pct)}% (R$ ${formatCurrency((vServ * pct) / 100)}).`,
        );
      } else if (totTrib?.pTotTrib && typeof totTrib.pTotTrib === "object") {
        const fed = Number(totTrib.pTotTrib.pTotTribFed ?? 0);
        const est = Number(totTrib.pTotTrib.pTotTribEst ?? 0);
        const mun = Number(totTrib.pTotTrib.pTotTribMun ?? 0);
        const totalPct = fed + est + mun;
        notesParts.push(
          `Tributos aproximados (Lei 12.741/2012): ${formatCurrency(totalPct)}% (R$ ${formatCurrency((vServ * totalPct) / 100)}) — Federal ${formatCurrency(fed)}%, Estadual ${formatCurrency(est)}%, Municipal ${formatCurrency(mun)}%.`,
        );
      } else if (totTrib?.vTotTrib && typeof totTrib.vTotTrib === "object") {
        const fed = Number(totTrib.vTotTrib.vTotTribFed ?? 0);
        const est = Number(totTrib.vTotTrib.vTotTribEst ?? 0);
        const mun = Number(totTrib.vTotTrib.vTotTribMun ?? 0);
        const totalVal = fed + est + mun;
        notesParts.push(
          `Tributos aproximados (Lei 12.741/2012): R$ ${formatCurrency(totalVal)} — Federal R$ ${formatCurrency(fed)}, Estadual R$ ${formatCurrency(est)}, Municipal R$ ${formatCurrency(mun)}.`,
        );
      }
      if (dps.prest.regTrib.opSimpNac === "3") {
        notesParts.push(
          "Documento emitido por ME ou EPP optante pelo Simples Nacional. Não gera direito a crédito fiscal de IPI ou ICMS.",
        );
      } else if (dps.prest.regTrib.opSimpNac === "2") {
        notesParts.push(
          "Documento emitido por Microempreendedor Individual (MEI) optante pelo Simples Nacional.",
        );
      }

      const ibsCbsTot = (
        inf as {
          IBSCBS?: {
            totCIBS?: {
              gIBS?: { vIBSTot?: number; gIBSCredPres?: { vCredPresIBS?: number } };
              gCBS?: { vCBS?: number; gCBSCredPres?: { vCredPresCBS?: number } };
            };
          };
        }
      ).IBSCBS?.totCIBS;
      if (ibsCbsTot) {
        const ibsParts: string[] = [];
        if (typeof ibsCbsTot.gIBS?.vIBSTot === "number") {
          ibsParts.push(`IBS R$ ${formatCurrency(ibsCbsTot.gIBS.vIBSTot)}`);
        }
        if (typeof ibsCbsTot.gCBS?.vCBS === "number") {
          ibsParts.push(`CBS R$ ${formatCurrency(ibsCbsTot.gCBS.vCBS)}`);
        }
        if (typeof ibsCbsTot.gIBS?.gIBSCredPres?.vCredPresIBS === "number") {
          ibsParts.push(`Créd. Pres. IBS R$ ${formatCurrency(ibsCbsTot.gIBS.gIBSCredPres.vCredPresIBS)}`);
        }
        if (typeof ibsCbsTot.gCBS?.gCBSCredPres?.vCredPresCBS === "number") {
          ibsParts.push(`Créd. Pres. CBS R$ ${formatCurrency(ibsCbsTot.gCBS.gCBSCredPres.vCredPresCBS)}`);
        }
        if (ibsParts.length > 0) {
          notesParts.push(`Reforma Tributária (LC 214/2025): ${ibsParts.join(" · ")}.`);
        }
      }
      if (options?.observacoes) {
        notesParts.push(options.observacoes.trim());
      }
      if (inf.xOutInf) {
        notesParts.push(inf.xOutInf.trim());
      }
      if (isCanceled) {
        const cancelAtText = options?.canceledAt ? ` em ${formatDateTime(options.canceledAt)}` : "";
        const cancelReasonText = options?.cancelReason ? ` — Motivo: ${options.cancelReason}` : "";
        notesParts.push(`NOTA CANCELADA${cancelAtText}${cancelReasonText}.`);
      }

      const fiscalNotes =
        notesParts.join(" ").trim() || "Sem informações fiscais complementares.";

      doc.font(fonts.regular).fontSize(7.4);
      const measuredNotesH = doc.heightOfString(fiscalNotes, {
        width: pageWidth - 24,
        lineGap: 2,
      });
      const notesContentH = Math.min(72, Math.max(24, measuredNotesH + 4));
      const obsBoxHeight = 19 + notesContentH + 14;

      const obsBodyY = drawSectionCard(doc, fonts, {
        x: startX,
        y: currentY,
        width: pageWidth,
        height: obsBoxHeight,
        title: "INFORMAÇÕES FISCAIS COMPLEMENTARES",
      });

      doc
        .fillColor(isCanceled ? CANCEL_TEXT : TEXT_DARK)
        .font(fonts.regular)
        .fontSize(7.4)
        .text(fiscalNotes, startX + 12, obsBodyY + 7, {
          width: pageWidth - 24,
          height: notesContentH,
          lineGap: 2,
        });

      currentY += obsBoxHeight + 7;

      // -----------------------------------------------------------------------
      // Consulta Pública & QR Code
      // -----------------------------------------------------------------------
      const qrBoxHeight = 86;
      doc
        .roundedRect(startX, currentY, pageWidth, qrBoxHeight, 5)
        .fillAndStroke(BG_SOFT, BORDER_LIGHT);

      const qrFrameSize = 70;
      const qrFrameX = startX + 10;
      const qrFrameY = currentY + 8;

      doc
        .roundedRect(qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 4)
        .fillAndStroke(BG_SURFACE, BORDER_LIGHT);

      doc.image(qrPng, qrFrameX + 3, qrFrameY + 3, {
        width: qrFrameSize - 6,
        height: qrFrameSize - 6,
      });

      const qrTextX = qrFrameX + qrFrameSize + 14;
      const qrTextWidth = pageWidth - qrFrameSize - 34;

      doc
        .fillColor(BRAND_NAVY)
        .font(fonts.bold)
        .fontSize(8)
        .text("CONSULTA PÚBLICA E VALIDAÇÃO DE AUTENTICIDADE", qrTextX, currentY + 10);

      doc
        .fillColor(TEXT_DARK)
        .font(fonts.regular)
        .fontSize(7.2)
        .text(
          "Aponte a câmera do celular para o QR Code ao lado ou acesse o Portal Nacional da NFS-e para verificar a autenticidade e validade jurídica deste documento diretamente na Receita Federal:",
          qrTextX,
          currentY + 23,
          { width: qrTextWidth, lineGap: 1.8 },
        );

      doc
        .fillColor(BRAND_PRIMARY)
        .font(fonts.semiBold)
        .fontSize(7)
        .text(urlConsulta, qrTextX, currentY + 48, {
          width: qrTextWidth,
          link: urlConsulta,
          underline: true,
        });

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.regular)
        .fontSize(6.5)
        .text(
          `Processado pela Receita Federal em ${formatDateTime(inf.dhProc)} • Aplicação: ${inf.verAplic || "1.0"}`,
          qrTextX,
          currentY + 67,
          { width: qrTextWidth, lineBreak: false },
        );

      currentY += qrBoxHeight + 10;

      // -----------------------------------------------------------------------
      // Marca d'água sutil (apenas Homologação ou Cancelada)
      // -----------------------------------------------------------------------
      if (isCanceled) {
        drawWatermark(doc, fonts, "NFS-e CANCELADA", CANCEL_DOT, 44);
      } else if (isHomolog) {
        drawWatermark(doc, fonts, "HOMOLOGAÇÃO · SEM VALOR FISCAL", HOMOLOG_DOT, 30);
      }

      // -----------------------------------------------------------------------
      // Rodapé institucional ancorado no final da página A4
      // -----------------------------------------------------------------------
      const footerY = Math.min(804, Math.max(currentY + 6, 796));
      doc
        .moveTo(startX, footerY)
        .lineTo(startX + pageWidth, footerY)
        .strokeColor(BORDER_LIGHT)
        .lineWidth(0.5)
        .stroke();

      doc
        .fillColor(TEXT_MUTED)
        .font(fonts.regular)
        .fontSize(6.5)
        .text(
          "Emitido via Facila (facila.com.br) • Sistema Integrado ao Ambiente de Dados Nacional da NFS-e",
          startX,
          footerY + 6,
          { width: pageWidth, align: "center", lineBreak: false },
        );

      doc.end();
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
