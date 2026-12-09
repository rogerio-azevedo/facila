import "server-only";

import PDFDocument from "pdfkit";

import { formatNfeAccessKeyGroups } from "@/lib/nfe/access-key";
import type {
  NfeBillingDuplicate,
  NfeRecipientSnapshot,
  NfeTotalsSnapshot,
  NfeTransportSnapshot,
} from "@/server/db/schema";
import { encodeCode128C } from "@/server/nfe/code128c";

export type DanfePdfItem = {
  sku: string;
  description: string;
  ncm: string;
  csosnOrCst: string;
  cfop: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  infAdProd?: string | null;
};

export type DanfePdfInput = {
  environment: "homologacao" | "producao";
  status: string;
  series: number;
  number: number;
  accessKey: string;
  natOp: string;
  protocol: string | null;
  authorizedAt: Date | null;
  issuedAt: Date;
  emitter: {
    legalName: string;
    tradeName?: string | null;
    cnpj: string;
    stateRegistration: string;
    street: string;
    number: string;
    complement?: string | null;
    neighborhood: string;
    city: string;
    uf: string;
    postalCode: string;
    phone?: string | null;
    crt: number;
  };
  recipient: NfeRecipientSnapshot;
  totals: NfeTotalsSnapshot;
  transport: NfeTransportSnapshot | null;
  billingDuplicates: NfeBillingDuplicate[];
  items: DanfePdfItem[];
  additionalInfo?: string | null;
};

const MOD_FRETE_LABELS: Record<string, string> = {
  "0": "0 - Emitente (CIF)",
  "1": "1 - Destinatário (FOB)",
  "2": "2 - Terceiros",
  "3": "3 - Próprio Remetente",
  "4": "4 - Próprio Destinat.",
  "9": "9 - Sem Frete",
};

function fmtMoney(value: number): string {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtQty(value: number): string {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function fmtDate(d: Date): string {
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function fmtDateTime(d: Date): string {
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function fmtDoc(doc: string): string {
  const digits = doc.replace(/\D/g, "");
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  return doc;
}

function fmtCep(cep: string): string {
  const digits = cep.replace(/\D/g, "");
  if (digits.length === 8) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return cep;
}

function drawLabeledBox(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  value: string,
  opts?: { align?: "left" | "right" | "center"; bold?: boolean; valueSize?: number },
) {
  doc
    .lineWidth(0.6)
    .strokeColor("#94a3b8")
    .rect(x, y, w, h)
    .stroke();
  doc
    .fillColor("#475569")
    .font("Helvetica-Bold")
    .fontSize(5.5)
    .text(label.toUpperCase(), x + 3, y + 2, { width: w - 6, lineBreak: false });
  doc
    .fillColor("#0f172a")
    .font(opts?.bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(opts?.valueSize ?? 7.5)
    .text(value || "—", x + 3, y + 9, {
      width: w - 6,
      height: h - 10,
      align: opts?.align ?? "left",
      ellipsis: true,
    });
}

function drawBarcode128C(
  doc: PDFKit.PDFDocument,
  accessKey: string,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const digits = accessKey.replace(/\D/g, "");
  if (digits.length !== 44) return;

  const encoded = encodeCode128C(digits);
  const quietModules = 8;
  const moduleWidth = width / (encoded.totalModules + quietModules * 2);
  let cursorX = x + quietModules * moduleWidth;

  doc.fillColor("#000000");
  for (let i = 0; i < encoded.runs.length; i++) {
    const runWidth = encoded.runs[i]! * moduleWidth;
    if (i % 2 === 0) {
      doc.rect(cursorX, y, runWidth, height).fill();
    }
    cursorX += runWidth;
  }
}

function drawWatermark(doc: PDFKit.PDFDocument, text: string) {
  doc.save();
  doc.fillOpacity(0.11);
  doc.fillColor("#dc2626");
  doc.font("Helvetica-Bold").fontSize(42);
  doc.rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] });
  doc.text(text, 40, doc.page.height / 2 - 20, {
    width: doc.page.width - 80,
    align: "center",
  });
  doc.restore();
}

export async function generateDanfePdf(input: DanfePdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 22,
      bufferPages: true,
      info: {
        Title: `DANFE NF-e ${input.number} Série ${input.series}`,
        Author: input.emitter.legalName,
        Creator: "Facila ERP",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const M = 22;
    const W = doc.page.width - M * 2; // 551 pt
    const navy = "#003366";
    const primary = "#1976d2";
    const nfeNumberStr = String(input.number).padStart(9, "0");
    const nfeFormatted = `${nfeNumberStr.slice(0, 3)}.${nfeNumberStr.slice(3, 6)}.${nfeNumberStr.slice(6)}`;

    let y = M;

    // 1. CANHOTO DESTACÁVEL
    const canhotoH = 44;
    const canhotoRightW = 115;
    const canhotoLeftW = W - canhotoRightW;
    doc.lineWidth(0.7).strokeColor("#64748b");
    doc.rect(M, y, canhotoLeftW, 20).stroke();
    doc
      .fillColor("#1e293b")
      .font("Helvetica")
      .fontSize(6)
      .text(
        `RECEBEMOS DE ${input.emitter.legalName.toUpperCase()} OS PRODUTOS/SERVIÇOS CONSTANTES DA NOTA FISCAL ELETRÔNICA INDICADA AO LADO. EMISSÃO: ${fmtDate(input.issuedAt)} · VALOR TOTAL: R$ ${fmtMoney(input.totals.vNF)} · DESTINATÁRIO: ${input.recipient.name.toUpperCase()}`,
        M + 4,
        y + 3,
        { width: canhotoLeftW - 8 },
      );

    drawLabeledBox(doc, M, y + 20, 120, 24, "DATA DE RECEBIMENTO", "");
    drawLabeledBox(
      doc,
      M + 120,
      y + 20,
      canhotoLeftW - 120,
      24,
      "IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR",
      "",
    );

    doc.rect(M + canhotoLeftW, y, canhotoRightW, canhotoH).stroke();
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(9)
      .text("NF-e", M + canhotoLeftW, y + 5, { width: canhotoRightW, align: "center" });
    doc
      .fillColor("#0f172a")
      .font("Helvetica-Bold")
      .fontSize(8)
      .text(`Nº ${nfeFormatted}`, M + canhotoLeftW, y + 18, {
        width: canhotoRightW,
        align: "center",
      })
      .text(`SÉRIE ${input.series}`, M + canhotoLeftW, y + 30, {
        width: canhotoRightW,
        align: "center",
      });

    y += canhotoH + 5;
    // Linha pontilhada de destaque
    doc
      .save()
      .dash(3, { space: 2 })
      .strokeColor("#94a3b8")
      .moveTo(M, y)
      .lineTo(M + W, y)
      .stroke()
      .undash()
      .restore();
    y += 6;

    // 2. CABEÇALHO PRINCIPAL (EMITENTE | DANFE | CÓDIGO DE BARRAS + CHAVE)
    const headerH = 92;
    const col1W = 210;
    const col2W = 105;
    const col3W = W - col1W - col2W;

    // Col 1: Emitente
    doc.lineWidth(0.7).strokeColor("#64748b").rect(M, y, col1W, headerH).stroke();
    doc.rect(M, y, col1W, 14).fill(navy);
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(7)
      .text("IDENTIFICAÇÃO DO EMITENTE", M + 4, y + 4, { width: col1W - 8 });

    doc
      .fillColor("#0f172a")
      .font("Helvetica-Bold")
      .fontSize(9)
      .text(input.emitter.tradeName || input.emitter.legalName, M + 5, y + 19, {
        width: col1W - 10,
        height: 22,
        ellipsis: true,
      });
    doc
      .fillColor("#334155")
      .font("Helvetica")
      .fontSize(6.8)
      .text(input.emitter.legalName, M + 5, y + 41, {
        width: col1W - 10,
        ellipsis: true,
      })
      .text(
        `${input.emitter.street}, ${input.emitter.number}${input.emitter.complement ? ` - ${input.emitter.complement}` : ""}`,
        M + 5,
        y + 51,
        { width: col1W - 10, ellipsis: true },
      )
      .text(
        `${input.emitter.neighborhood} - ${input.emitter.city}/${input.emitter.uf} - CEP ${fmtCep(input.emitter.postalCode)}`,
        M + 5,
        y + 61,
        { width: col1W - 10, ellipsis: true },
      )
      .text(
        `CNPJ: ${fmtDoc(input.emitter.cnpj)} · IE: ${input.emitter.stateRegistration}`,
        M + 5,
        y + 73,
        { width: col1W - 10 },
      );

    // Col 2: Bloco DANFE
    const col2X = M + col1W;
    doc.lineWidth(0.7).strokeColor("#64748b").rect(col2X, y, col2W, headerH).stroke();
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(12)
      .text("DANFE", col2X, y + 6, { width: col2W, align: "center" });
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(6)
      .text("Documento Auxiliar da\nNota Fiscal Eletrônica", col2X + 4, y + 21, {
        width: col2W - 8,
        align: "center",
      });
    doc
      .fillColor("#0f172a")
      .font("Helvetica-Bold")
      .fontSize(6.5)
      .text("0 - ENTRADA\n1 - SAÍDA", col2X + 8, y + 40, { width: 58 });
    doc.rect(col2X + 74, y + 41, 16, 16).stroke();
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .text("1", col2X + 74, y + 44, { width: 16, align: "center" });
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .text(`Nº ${nfeFormatted}`, col2X + 4, y + 63, { width: col2W - 8, align: "center" })
      .text(`SÉRIE ${input.series}`, col2X + 4, y + 75, {
        width: col2W - 8,
        align: "center",
      });

    // Col 3: Código de Barras + Chave de Acesso
    const col3X = col2X + col2W;
    doc.lineWidth(0.7).strokeColor("#64748b").rect(col3X, y, col3W, headerH).stroke();
    drawBarcode128C(doc, input.accessKey, col3X + 8, y + 7, col3W - 16, 34);
    doc
      .moveTo(col3X, y + 46)
      .lineTo(col3X + col3W, y + 46)
      .stroke();
    doc
      .fillColor("#475569")
      .font("Helvetica-Bold")
      .fontSize(5.5)
      .text("CHAVE DE ACESSO", col3X + 4, y + 49);
    doc
      .fillColor("#0f172a")
      .font("Helvetica-Bold")
      .fontSize(7)
      .text(formatNfeAccessKeyGroups(input.accessKey), col3X + 4, y + 57, {
        width: col3W - 8,
        align: "center",
      });
    doc
      .moveTo(col3X, y + 70)
      .lineTo(col3X + col3W, y + 70)
      .stroke();
    doc
      .fillColor("#475569")
      .font("Helvetica")
      .fontSize(5.7)
      .text(
        "Consulta de autenticidade no portal nacional da NF-e\nwww.nfe.fazenda.gov.br/portal ou no site da SEFAZ Autorizadora",
        col3X + 4,
        y + 73,
        { width: col3W - 8, align: "center" },
      );

    y += headerH;

    // 3. NATUREZA DA OPERAÇÃO + PROTOCOLO
    drawLabeledBox(doc, M, y, col1W + col2W, 22, "NATUREZA DA OPERAÇÃO", input.natOp, {
      bold: true,
    });
    drawLabeledBox(
      doc,
      col3X,
      y,
      col3W,
      22,
      "PROTOCOLO DE AUTORIZAÇÃO DE USO",
      input.protocol
        ? `${input.protocol} — ${input.authorizedAt ? fmtDateTime(input.authorizedAt) : fmtDateTime(input.issuedAt)}`
        : "PENDENTE / SEM PROTOCOLO",
      { bold: true, valueSize: 7 },
    );
    y += 22;

    drawLabeledBox(
      doc,
      M,
      y,
      W / 3,
      20,
      "INSCRIÇÃO ESTADUAL",
      input.emitter.stateRegistration,
    );
    drawLabeledBox(
      doc,
      M + W / 3,
      y,
      W / 3,
      20,
      "INSC. ESTADUAL DO SUBST. TRIB.",
      "",
    );
    drawLabeledBox(
      doc,
      M + (W * 2) / 3,
      y,
      W / 3,
      20,
      "CNPJ",
      fmtDoc(input.emitter.cnpj),
      { bold: true },
    );
    y += 25;

    // 4. DESTINATÁRIO / REMETENTE
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(6.8)
      .text("DESTINATÁRIO / REMETENTE", M, y);
    y += 9;

    const r = input.recipient;
    drawLabeledBox(doc, M, y, W * 0.58, 21, "NOME / RAZÃO SOCIAL", r.name, { bold: true });
    drawLabeledBox(doc, M + W * 0.58, y, W * 0.24, 21, "CNPJ / CPF", fmtDoc(r.document), {
      bold: true,
    });
    drawLabeledBox(
      doc,
      M + W * 0.82,
      y,
      W * 0.18,
      21,
      "DATA DA EMISSÃO",
      fmtDate(input.issuedAt),
      { align: "center" },
    );
    y += 21;

    drawLabeledBox(
      doc,
      M,
      y,
      W * 0.48,
      21,
      "ENDEREÇO",
      `${r.street}, ${r.number}${r.complement ? ` ${r.complement}` : ""}`,
    );
    drawLabeledBox(doc, M + W * 0.48, y, W * 0.22, 21, "BAIRRO / DISTRITO", r.neighborhood);
    drawLabeledBox(doc, M + W * 0.7, y, W * 0.12, 21, "CEP", fmtCep(r.postalCode), {
      align: "center",
    });
    drawLabeledBox(
      doc,
      M + W * 0.82,
      y,
      W * 0.18,
      21,
      "DATA SAÍDA/ENTRADA",
      fmtDate(input.issuedAt),
      { align: "center" },
    );
    y += 21;

    drawLabeledBox(doc, M, y, W * 0.36, 21, "MUNICÍPIO", r.city);
    drawLabeledBox(doc, M + W * 0.36, y, W * 0.18, 21, "FONE / FAX", r.phone || "");
    drawLabeledBox(doc, M + W * 0.54, y, W * 0.08, 21, "UF", r.uf.toUpperCase(), {
      align: "center",
    });
    drawLabeledBox(
      doc,
      M + W * 0.62,
      y,
      W * 0.2,
      21,
      "INSCRIÇÃO ESTADUAL",
      r.ie || (r.indIEDest === "2" ? "ISENTO" : "NÃO CONTRIB."),
    );
    drawLabeledBox(
      doc,
      M + W * 0.82,
      y,
      W * 0.18,
      21,
      "HORA SAÍDA",
      input.issuedAt.toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      }),
      { align: "center" },
    );
    y += 26;

    // 5. FATURA / DUPLICATAS (quando houver)
    if (input.billingDuplicates.length > 0) {
      doc
        .fillColor(navy)
        .font("Helvetica-Bold")
        .fontSize(6.8)
        .text("FATURA / DUPLICATAS", M, y);
      y += 9;
      const shown = input.billingDuplicates.slice(0, 6);
      const cellW = W / shown.length;
      shown.forEach((dup, idx) => {
        drawLabeledBox(
          doc,
          M + idx * cellW,
          y,
          cellW,
          24,
          `DUP. ${dup.nDup}`,
          `Venc: ${dup.dVenc.split("-").reverse().join("/")} · R$ ${fmtMoney(dup.vDup)}`,
          { valueSize: 6.5 },
        );
      });
      y += 29;
    }

    // 6. CÁLCULO DO IMPOSTO
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(6.8)
      .text("CÁLCULO DO IMPOSTO", M, y);
    y += 9;

    const t = input.totals;
    const taxRow1: Array<[string, string]> = [
      ["BASE DE CÁLC. ICMS", fmtMoney(0)],
      ["VALOR DO ICMS", fmtMoney(t.vIcms)],
      ["BASE CÁLC. ICMS ST", fmtMoney(0)],
      ["VALOR DO ICMS ST", fmtMoney(t.vSt)],
      ["V. TOTAL DOS PRODUTOS", fmtMoney(t.vProd)],
    ];
    const taxW1 = W / 5;
    taxRow1.forEach(([lbl, val], idx) => {
      drawLabeledBox(doc, M + idx * taxW1, y, taxW1, 21, lbl, val, {
        align: "right",
        bold: idx === 4,
      });
    });
    y += 21;

    const taxRow2: Array<[string, string]> = [
      ["VALOR DO FRETE", fmtMoney(t.vFrete)],
      ["VALOR DO SEGURO", fmtMoney(t.vSeg)],
      ["DESCONTO", fmtMoney(t.vDesc)],
      ["OUTRAS DESPESAS", fmtMoney(t.vOutro)],
      ["VALOR DO IPI", fmtMoney(t.vIpi)],
      ["VALOR TOTAL DA NOTA", fmtMoney(t.vNF)],
    ];
    const taxW2 = W / 6;
    taxRow2.forEach(([lbl, val], idx) => {
      drawLabeledBox(doc, M + idx * taxW2, y, taxW2, 21, lbl, val, {
        align: "right",
        bold: idx === 5,
      });
    });
    y += 26;

    // 7. TRANSPORTADOR / VOLUMES
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(6.8)
      .text("TRANSPORTADOR / VOLUMES TRANSPORTADOS", M, y);
    y += 9;

    const tr = input.transport;
    drawLabeledBox(
      doc,
      M,
      y,
      W * 0.44,
      20,
      "RAZÃO SOCIAL",
      tr?.carrierName || "FRETE NÃO CONTRATADO / PRÓPRIO",
    );
    drawLabeledBox(
      doc,
      M + W * 0.44,
      y,
      W * 0.24,
      20,
      "FRETE POR CONTA",
      MOD_FRETE_LABELS[tr?.modFrete ?? "9"] ?? "9 - Sem Frete",
    );
    drawLabeledBox(
      doc,
      M + W * 0.68,
      y,
      W * 0.14,
      20,
      "UF / VOLUMES",
      tr?.volumesCount ? `${tr.volumesCount} ${tr.volumesSpecies ?? "VOL"}` : "—",
    );
    drawLabeledBox(
      doc,
      M + W * 0.82,
      y,
      W * 0.18,
      20,
      "PESO BRUTO / LÍQ.",
      tr?.grossWeightKg ? `${tr.grossWeightKg} kg` : "—",
      { align: "right" },
    );
    y += 25;

    // 8. TABELA DE DADOS DOS PRODUTOS / SERVIÇOS (com paginação automática)
    const cols = [
      { key: "sku", label: "CÓDIGO", w: 54, align: "left" as const },
      { key: "desc", label: "DESCRIÇÃO DO PRODUTO / SERVIÇO", w: 215, align: "left" as const },
      { key: "ncm", label: "NCM/SH", w: 46, align: "center" as const },
      { key: "csosn", label: "CSOSN", w: 32, align: "center" as const },
      { key: "cfop", label: "CFOP", w: 30, align: "center" as const },
      { key: "unit", label: "UN", w: 24, align: "center" as const },
      { key: "qty", label: "QTD", w: 42, align: "right" as const },
      { key: "unitPrice", label: "V. UNIT.", w: 52, align: "right" as const },
      { key: "total", label: "V. TOTAL", w: 56, align: "right" as const },
    ];

    const drawItemsTableHeader = (startY: number) => {
      doc
        .fillColor(navy)
        .font("Helvetica-Bold")
        .fontSize(6.8)
        .text("DADOS DOS PRODUTOS / SERVIÇOS", M, startY);
      const hy = startY + 9;
      doc.rect(M, hy, W, 15).fill(navy);
      let cx = M;
      for (const col of cols) {
        doc
          .fillColor("#ffffff")
          .font("Helvetica-Bold")
          .fontSize(5.8)
          .text(col.label, cx + 2, hy + 4.5, { width: col.w - 4, align: col.align });
        cx += col.w;
      }
      return hy + 15;
    };

    y = drawItemsTableHeader(y);

    const footerReserve = 98;
    const maxTableY = doc.page.height - M - footerReserve;

    input.items.forEach((item, index) => {
      const hasNote = Boolean(item.infAdProd?.trim());
      const descText = hasNote
        ? `${item.description}\n${item.infAdProd}`
        : item.description;

      doc.font("Helvetica").fontSize(6.6);
      const textHeight = doc.heightOfString(descText, { width: cols[1]!.w - 6 });
      const rowH = Math.max(16, textHeight + 6);

      if (y + rowH > maxTableY) {
        doc.addPage();
        y = M;
        doc
          .fillColor(primary)
          .font("Helvetica-Bold")
          .fontSize(7.5)
          .text(
            `DANFE · NF-e Nº ${nfeFormatted} · SÉRIE ${input.series} · CHAVE: ${formatNfeAccessKeyGroups(input.accessKey)}`,
            M,
            y,
            { width: W },
          );
        y += 14;
        y = drawItemsTableHeader(y);
      }

      if (index % 2 === 1) {
        doc.rect(M, y, W, rowH).fill("#f8fafc");
      }
      doc.lineWidth(0.4).strokeColor("#cbd5e1").rect(M, y, W, rowH).stroke();

      const values = [
        item.sku,
        descText,
        item.ncm,
        item.csosnOrCst,
        item.cfop,
        item.unit,
        fmtQty(item.quantity),
        fmtMoney(item.unitPrice),
        fmtMoney(item.totalPrice),
      ];

      let cx = M;
      cols.forEach((col, ci) => {
        doc
          .fillColor("#0f172a")
          .font(ci === 8 ? "Helvetica-Bold" : "Helvetica")
          .fontSize(ci === 1 ? 6.5 : 6.7)
          .text(values[ci]!, cx + 3, y + 3, {
            width: col.w - 6,
            align: col.align,
          });
        cx += col.w;
      });

      y += rowH;
    });

    // 9. DADOS ADICIONAIS / INFORMAÇÕES COMPLEMENTARES
    const adicY = Math.max(y + 10, doc.page.height - M - 82);
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(6.8)
      .text("DADOS ADICIONAIS", M, adicY);

    const adicLines: string[] = [];
    if (input.emitter.crt === 1 || input.emitter.crt === 4) {
      adicLines.push(
        "DOCUMENTO EMITIDO POR ME OU EPP OPTANTE PELO SIMPLES NACIONAL. NÃO GERA DIREITO A CRÉDITO FISCAL DE IPI.",
      );
    }
    if (input.additionalInfo?.trim()) {
      adicLines.push(input.additionalInfo.trim());
    }
    adicLines.push("Emitido com Facila ERP · Transmissão direta SEFAZ NF-e 4.00.");

    drawLabeledBox(
      doc,
      M,
      adicY + 9,
      W * 0.68,
      58,
      "INFORMAÇÕES COMPLEMENTARES",
      adicLines.join(" | "),
      { valueSize: 6.4 },
    );
    drawLabeledBox(doc, M + W * 0.68, adicY + 9, W * 0.32, 58, "RESERVADO AO FISCO", "");

    // 10. PAGINAÇÃO E MARCA D'ÁGUA EM TODAS AS PÁGINAS
    const range = doc.bufferedPageRange();
    const watermarkText =
      input.status === "cancelled"
        ? "NF-e CANCELADA"
        : input.status === "denied"
          ? "USO DENEGADO"
          : input.environment === "homologacao"
            ? "SEM VALOR FISCAL - HOMOLOGAÇÃO"
            : null;

    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      if (watermarkText) {
        drawWatermark(doc, watermarkText);
      }
      doc
        .fillColor("#64748b")
        .font("Helvetica")
        .fontSize(6)
        .text(
          `Folha ${i + 1} de ${range.count} · Facila ERP`,
          M,
          doc.page.height - 14,
          { width: W, align: "right" },
        );
    }

    doc.end();
  });
}
