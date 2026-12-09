import "server-only";

import PDFDocument from "pdfkit";

import { formatCurrency } from "@/lib/format-currency";
import {
  serviceOrderBillingModeLabels,
  serviceOrderPriorityLabels,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";
import type { ServiceOrderChecklistRecord } from "@/server/dal/service-order-checklists";
import type { ServiceOrderItemRecord } from "@/server/dal/service-order-items";
import type { ServiceOrderRecord } from "@/server/dal/service-orders";

export type ServiceOrderReportPdfInput = {
  companyName: string;
  clientName: string;
  clientDocument?: string | null;
  addressLabel?: string | null;
  technicianName?: string | null;
  typeName?: string | null;
  order: ServiceOrderRecord;
  items: ServiceOrderItemRecord[];
  checklists: ServiceOrderChecklistRecord[];
};

export async function generateServiceOrderReportPdf(
  input: ServiceOrderReportPdfInput,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 42 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { order } = input;
    const navy = "#003366";
    const primary = "#1976d2";
    const muted = "#647383";
    const textDark = "#1d2732";

    // Header Bar
    doc.rect(0, 0, doc.page.width, 76).fill(navy);
    doc
      .fillColor("#ffffff")
      .fontSize(18)
      .font("Helvetica-Bold")
      .text(input.companyName, 42, 22, { width: 340 });
    doc
      .fontSize(9)
      .font("Helvetica")
      .fillColor("#b3e5fc")
      .text("ORDEM DE SERVIÇO & LAUDO TÉCNICO", 42, 46);

    doc
      .fillColor("#ffffff")
      .fontSize(16)
      .font("Helvetica-Bold")
      .text(order.code, 400, 22, { width: 150, align: "right" });
    doc
      .fontSize(9)
      .font("Helvetica")
      .fillColor("#b3e5fc")
      .text(serviceOrderStatusLabels[order.status].toUpperCase(), 400, 44, {
        width: 150,
        align: "right",
      });

    doc.moveDown(3);
    doc.y = 94;

    // Title & Metadata
    doc.fillColor(textDark).fontSize(14).font("Helvetica-Bold").text(order.title);
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .font("Helvetica")
      .fillColor(muted)
      .text(
        [
          input.typeName ? `Tipo: ${input.typeName}` : null,
          `Prioridade: ${serviceOrderPriorityLabels[order.priority]}`,
          input.technicianName ? `Técnico: ${input.technicianName}` : null,
          `Abertura: ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.createdAt))}`,
        ]
          .filter(Boolean)
          .join("  •  "),
      );

    doc.moveDown(1);

    // Client Card
    const cardTop = doc.y;
    doc
      .roundedRect(42, cardTop, doc.page.width - 84, 58, 6)
      .fillAndStroke("#f7f9fb", "#dfe5eb");
    doc
      .fillColor(navy)
      .fontSize(9)
      .font("Helvetica-Bold")
      .text("CLIENTE E LOCAL DE ATENDIMENTO", 54, cardTop + 10);
    doc
      .fillColor(textDark)
      .fontSize(10)
      .font("Helvetica-Bold")
      .text(
        `${input.clientName}${input.clientDocument ? ` (${input.clientDocument})` : ""}`,
        54,
        cardTop + 24,
      );
    doc
      .fillColor(muted)
      .fontSize(9)
      .font("Helvetica")
      .text(input.addressLabel || "Endereço não especificado", 54, cardTop + 40);

    doc.y = cardTop + 72;

    // Description & Technical Report
    if (order.description) {
      doc.fillColor(navy).fontSize(10).font("Helvetica-Bold").text("SOLICITAÇÃO / RELATO INICIAL");
      doc.moveDown(0.2);
      doc.fillColor(textDark).fontSize(9.5).font("Helvetica").text(order.description);
      doc.moveDown(0.8);
    }

    if (order.customerSummary || order.technicalReport) {
      doc.fillColor(navy).fontSize(10).font("Helvetica-Bold").text("LAUDO TÉCNICO EXECUTADO");
      doc.moveDown(0.2);
      doc
        .fillColor(textDark)
        .fontSize(9.5)
        .font("Helvetica")
        .text(order.customerSummary || order.technicalReport || "");
      doc.moveDown(0.8);
    }

    // Checklists
    if (input.checklists.length > 0) {
      doc.fillColor(navy).fontSize(10).font("Helvetica-Bold").text("CHECKLISTS DE INSPEÇÃO");
      doc.moveDown(0.3);
      for (const checklist of input.checklists) {
        doc.fillColor(primary).fontSize(9.5).font("Helvetica-Bold").text(checklist.title);
        for (const item of checklist.items) {
          const mark =
            item.status === "ok"
              ? "[OK]"
              : item.status === "fail"
                ? "[FALHA]"
                : item.status === "na"
                  ? "[N/A]"
                  : "[ ]";
          doc
            .fillColor(item.status === "fail" ? "#dc2626" : textDark)
            .fontSize(9)
            .font("Helvetica")
            .text(
              `  ${mark} ${item.label}${item.note ? ` — Obs: ${item.note}` : ""}`,
            );
        }
        doc.moveDown(0.4);
      }
      doc.moveDown(0.4);
    }

    // Items Table
    if (input.items.length > 0) {
      doc.fillColor(navy).fontSize(10).font("Helvetica-Bold").text("PEÇAS, EQUIPAMENTOS E SERVIÇOS");
      doc.moveDown(0.4);
      let billableTotal = 0;

      for (const item of input.items) {
        const isBillable =
          item.billingMode === "billable_now" || item.billingMode === "billable_next_cycle";
        if (isBillable && item.approvalStatus !== "rejected") {
          billableTotal += Number(item.totalPrice);
        }

        const serialsText =
          item.serialNumbers.length > 0 ? ` | S/N: ${item.serialNumbers.join(", ")}` : "";
        doc
          .fillColor(textDark)
          .fontSize(9)
          .font("Helvetica-Bold")
          .text(
            `• ${item.description} (${Number(item.quantity)} ${item.unit})${serialsText}`,
          );
        doc
          .fillColor(muted)
          .fontSize(8.5)
          .font("Helvetica")
          .text(
            `   Modalidade: ${serviceOrderBillingModeLabels[item.billingMode]}  |  Valor: ${
              isBillable ? formatCurrency(Number(item.totalPrice)) : "Sem cobrança avulsa"
            }`,
          );
      }

      doc.moveDown(0.4);
      doc
        .fillColor(navy)
        .fontSize(10)
        .font("Helvetica-Bold")
        .text(`Total faturável: ${formatCurrency(billableTotal)}`, { align: "right" });
      doc.moveDown(1);
    }

    // Approval & Signature Footer
    if (order.quoteApprovedAt || order.customerSignedAt) {
      doc
        .moveTo(42, doc.y)
        .lineTo(doc.page.width - 42, doc.y)
        .stroke("#dfe5eb");
      doc.moveDown(0.6);

      if (order.quoteApprovedAt) {
        doc
          .fillColor(muted)
          .fontSize(8.5)
          .font("Helvetica")
          .text(
            `Orçamento aprovado digitalmente por ${order.quoteApprovedByName || "Cliente"} em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.quoteApprovedAt))}.`,
          );
      }
      if (order.customerSignedAt) {
        doc
          .fillColor(textDark)
          .fontSize(9)
          .font("Helvetica-Bold")
          .text(
            `Recebido e assinado por: ${order.customerSignedByName || "Responsável no local"} em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(order.customerSignedAt))}.`,
          );
      }
    }

    doc.end();
  });
}
