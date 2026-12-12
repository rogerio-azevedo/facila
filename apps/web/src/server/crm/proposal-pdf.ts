import "server-only";

import PDFDocument from "pdfkit";

import type { LoadedPublicProposal } from "@/server/crm/proposals-service";

function fmtBrl(value: number | string): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(value || 0));
}

function fmtDate(dt: Date | null | undefined): string {
  if (!dt) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(new Date(dt));
}

const PAYMENT_LABELS: Record<string, string> = {
  pix: "Pix",
  boleto: "Boleto Bancário",
  transfer: "Transferência",
  cash: "Dinheiro",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  other: "Outro",
};

const CYCLE_LABELS: Record<string, string> = {
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

export async function renderProposalPdfBuffer(loaded: LoadedPublicProposal): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 44 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width - 88;
    const navy = "#003366";
    const primary = "#1976d2";
    const muted = "#555555";
    const dark = "#212121";

    // Cabeçalho institucional
    doc.rect(0, 0, doc.page.width, 84).fill(navy);
    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(17)
      .text(loaded.company.name, 44, 24, { width: pageWidth - 150 });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#b3e5fc")
      .text(
        [loaded.company.legalName, loaded.company.phone, loaded.company.email]
          .filter(Boolean)
          .join("  •  "),
        44,
        48,
        { width: pageWidth - 150 },
      );

    doc
      .fillColor("#ffffff")
      .font("Helvetica-Bold")
      .fontSize(12)
      .text(loaded.proposal.code, doc.page.width - 190, 26, { width: 146, align: "right" });
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor("#b3e5fc")
      .text(`Validade: ${fmtDate(loaded.proposal.validUntil)}`, doc.page.width - 190, 44, {
        width: 146,
        align: "right",
      });

    doc.y = 104;

    // Título e Cliente
    doc.fillColor(navy).font("Helvetica-Bold").fontSize(15).text(loaded.proposal.title, 44);
    doc.moveDown(0.3);
    doc
      .fillColor(muted)
      .font("Helvetica")
      .fontSize(10)
      .text(
        `Preparada para: ${loaded.customer.tradeName || loaded.customer.name}  •  Emissão: ${fmtDate(loaded.proposal.createdAt)}`,
      );

    doc.moveDown(0.7);

    if (loaded.proposal.scopeSummary) {
      doc.fillColor(navy).font("Helvetica-Bold").fontSize(10).text("Diagnóstico / Escopo", 44);
      doc.moveDown(0.2);
      doc
        .fillColor(dark)
        .font("Helvetica")
        .fontSize(9)
        .text(loaded.proposal.scopeSummary, { width: pageWidth });
      doc.moveDown(0.7);
    }

    const oneTimeItems = loaded.items.filter((i) => i.billingKind === "one_time");
    const recurringItems = loaded.items.filter((i) => i.billingKind === "recurring");

    const drawSection = (title: string, items: typeof loaded.items, isRecurring: boolean) => {
      if (items.length === 0) return;

      doc.fillColor(primary).font("Helvetica-Bold").fontSize(11).text(title, 44);
      doc.moveDown(0.35);

      const startY = doc.y;
      doc.rect(44, startY, pageWidth, 20).fill("#eef4fb");
      doc.fillColor(navy).font("Helvetica-Bold").fontSize(8.5);
      doc.text("ITEM / DESCRIÇÃO", 50, startY + 6, { width: 240 });
      doc.text("QTD", 295, startY + 6, { width: 45, align: "right" });
      doc.text("UNITÁRIO", 345, startY + 6, { width: 75, align: "right" });
      doc.text("TOTAL", 425, startY + 6, { width: 78, align: "right" });

      doc.y = startY + 24;

      for (const item of items) {
        if (doc.y > 700) {
          doc.addPage();
          doc.y = 50;
        }
        const rowY = doc.y;
        const cycleSuffix =
          isRecurring && item.billingCycle
            ? ` (${CYCLE_LABELS[item.billingCycle] ?? item.billingCycle})`
            : "";

        doc.fillColor(dark).font("Helvetica").fontSize(9.5);
        doc.text(`${item.description}${cycleSuffix}`, 50, rowY, { width: 240 });
        doc.text(`${Number(item.quantity)} ${item.unit}`, 295, rowY, {
          width: 45,
          align: "right",
        });
        doc.text(fmtBrl(item.unitPrice), 345, rowY, { width: 75, align: "right" });
        doc.font("Helvetica-Bold").text(fmtBrl(item.totalPrice), 425, rowY, {
          width: 78,
          align: "right",
        });

        const nextY = Math.max(doc.y, rowY + 18) + 4;
        doc
          .moveTo(44, nextY)
          .lineTo(44 + pageWidth, nextY)
          .strokeColor("#e5e7eb")
          .lineWidth(0.5)
          .stroke();
        doc.y = nextY + 6;
      }

      doc.moveDown(0.6);
    };

    drawSection("Itens Avulsos (Produtos / Serviços)", oneTimeItems, false);
    drawSection("Serviços Recorrentes (Assinatura / Contrato)", recurringItems, true);

    // Resumo Financeiro
    const boxY = doc.y + 4;
    const hasFreight = Number(loaded.proposal.freightAmount || 0) > 0;
    const hasDiscount = Number(loaded.proposal.discountAmount || 0) > 0;
    const boxHeight = 68 + (hasFreight ? 14 : 0) + (hasDiscount ? 14 : 0);
    doc.rect(44, boxY, pageWidth, boxHeight).fill("#f5f7fa");
    doc.fillColor(navy).font("Helvetica-Bold").fontSize(10).text("Resumo de Investimento", 56, boxY + 10);

    let lineY = boxY + 28;
    if (hasFreight) {
      doc
        .fillColor(muted)
        .font("Helvetica")
        .fontSize(8.5)
        .text(`Frete / Deslocamento: ${fmtBrl(loaded.proposal.freightAmount)}`, 56, lineY);
      lineY += 14;
    }
    if (Number(loaded.proposal.totalOneTimeAmount) > 0) {
      doc
        .fillColor(dark)
        .font("Helvetica")
        .fontSize(10)
        .text("Total Avulso:", 56, lineY)
        .font("Helvetica-Bold")
        .text(fmtBrl(loaded.proposal.totalOneTimeAmount), 220, lineY, {
          width: pageWidth - 188,
          align: "right",
        });
      lineY += 16;
    }

    if (Number(loaded.proposal.totalMrrAmount) > 0) {
      doc
        .fillColor(dark)
        .font("Helvetica")
        .fontSize(10)
        .text("Total Recorrente (MRR):", 56, lineY)
        .font("Helvetica-Bold")
        .fillColor(primary)
        .text(`${fmtBrl(loaded.proposal.totalMrrAmount)} / mês`, 220, lineY, {
          width: pageWidth - 188,
          align: "right",
        });
      lineY += 16;
    }

    if (hasDiscount) {
      doc
        .fillColor(muted)
        .font("Helvetica")
        .fontSize(8.5)
        .text(`Desconto aplicado: ${fmtBrl(loaded.proposal.discountAmount)}`, 56, lineY);
    }

    doc.y = boxY + boxHeight + 14;

    // Condições comerciais
    doc
      .fillColor(navy)
      .font("Helvetica-Bold")
      .fontSize(10)
      .text("Condições Comerciais", 44);
    doc.moveDown(0.25);
    doc
      .fillColor(dark)
      .font("Helvetica")
      .fontSize(9.5)
      .text(
        `Forma de pagamento: ${PAYMENT_LABELS[loaded.proposal.paymentMethod] ?? loaded.proposal.paymentMethod} (${loaded.proposal.installmentsCount}x)`,
      );

    if (loaded.proposal.deliveryTerms) {
      doc.moveDown(0.2);
      doc
        .fillColor(dark)
        .fontSize(9)
        .text(`Prazo de entrega / execução: ${loaded.proposal.deliveryTerms}`, {
          width: pageWidth,
        });
    }
    if (loaded.proposal.warrantyTerms) {
      doc.moveDown(0.2);
      doc
        .fillColor(dark)
        .fontSize(9)
        .text(`Garantia: ${loaded.proposal.warrantyTerms}`, { width: pageWidth });
    }

    if (loaded.proposal.paymentTerms) {
      doc.moveDown(0.3);
      doc.fillColor(muted).fontSize(9).text(loaded.proposal.paymentTerms, { width: pageWidth });
    }
    if (loaded.proposal.notes) {
      doc.moveDown(0.5);
      doc.fillColor(navy).font("Helvetica-Bold").fontSize(10).text("Observações", 44);
      doc.moveDown(0.2);
      doc.fillColor(dark).font("Helvetica").fontSize(9).text(loaded.proposal.notes, {
        width: pageWidth,
      });
    }

    // Carimbo de aceite digital
    if (loaded.proposal.status === "accepted" && loaded.proposal.acceptedAt) {
      doc.moveDown(1);
      const stampY = doc.y;
      doc.rect(44, stampY, pageWidth, 48).fill("#e8f5e9");
      doc
        .fillColor("#1b5e20")
        .font("Helvetica-Bold")
        .fontSize(10)
        .text("PROPOSTA APROVADA DIGITALMENTE", 56, stampY + 10);
      doc
        .font("Helvetica")
        .fontSize(8.5)
        .text(
          `Aprovado por ${loaded.proposal.acceptedByName ?? "Cliente"} em ${new Intl.DateTimeFormat(
            "pt-BR",
            { dateStyle: "short", timeStyle: "short" },
          ).format(new Date(loaded.proposal.acceptedAt))}`,
          56,
          stampY + 26,
        );
    }

    doc.end();
  });
}
