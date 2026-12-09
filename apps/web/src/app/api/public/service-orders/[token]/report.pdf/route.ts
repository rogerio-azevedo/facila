import { NextResponse } from "next/server";

import { loadPublicServiceOrderByToken } from "@/server/service-orders/public-service-order";
import { generateServiceOrderReportPdf } from "@/server/service-orders/report-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteParams = {
  params: Promise<{ token: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { token } = await params;
  const loaded = await loadPublicServiceOrderByToken(token, {
    includeAttachmentUrls: false,
  });

  if (!loaded) {
    return NextResponse.json(
      { error: "Ordem de serviço não encontrada." },
      { status: 404 },
    );
  }

  // Sanitiza itens para nunca depender ou vazar custo unitário
  const sanitizedItems = loaded.items.map((item) => ({
    ...item,
    unitCost: "0.0000",
  }));

  const pdfBuffer = await generateServiceOrderReportPdf({
    companyName: loaded.company.legalName || loaded.company.name,
    clientName: loaded.client.name,
    clientDocument: loaded.client.document,
    addressLabel: loaded.addressLabel,
    technicianName: loaded.technicianName,
    typeName: loaded.typeName,
    order: {
      ...loaded.order,
      internalNotes: null,
    },
    items: sanitizedItems,
    checklists: loaded.checklists,
  });

  const safeFilename = loaded.order.code.replace(/[^a-zA-Z0-9_-]/g, "");

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="Laudo-${safeFilename}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
