import { NextResponse } from "next/server";

import { getPrimaryAddressForIssuer } from "@/server/dal/addresses";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { getIssuerById } from "@/server/dal/issuers";
import { listProductInvoiceItems } from "@/server/dal/product-invoice-items";
import { getProductInvoiceById } from "@/server/dal/product-invoices";
import { generateDanfePdf } from "@/server/nfe/danfe-generator";
import { can } from "@/server/policies";
import { readProductInvoiceFile } from "@/server/storage/r2-product-invoices";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:read")) {
      throw new ForbiddenError();
    }

    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind") ?? "danfe";

    const invoice = await getProductInvoiceById(id);
    if (!invoice) {
      return NextResponse.json({ error: "NF-e não encontrada." }, { status: 404 });
    }

    if (kind === "xml" || kind === "signed_xml") {
      const fileKey =
        kind === "xml"
          ? invoice.nfeProcXmlKey || invoice.signedXmlKey
          : invoice.signedXmlKey;
      if (!fileKey) {
        return NextResponse.json(
          { error: "XML não armazenado para esta NF-e." },
          { status: 404 },
        );
      }

      const buf = await readProductInvoiceFile(fileKey);
      if (!buf) {
        return NextResponse.json(
          { error: "Arquivo XML não encontrado no storage." },
          { status: 404 },
        );
      }

      const fileName = invoice.accessKey
        ? `NFe${invoice.accessKey}${kind === "xml" ? "-procNFe" : "-assinada"}.xml`
        : `NFe-${invoice.number}.xml`;

      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "content-type": "application/xml; charset=utf-8",
          "content-disposition": `attachment; filename="${fileName}"`,
          "cache-control": "private, max-age=300",
        },
      });
    }

    // DANFE PDF: lê do R2 se existir, ou gera sob demanda a partir dos snapshots
    let pdfBuffer: Buffer | null = invoice.danfePdfKey
      ? await readProductInvoiceFile(invoice.danfePdfKey)
      : null;

    if (!pdfBuffer) {
      if (!invoice.accessKey || !invoice.recipientSnapshot || !invoice.totalsSnapshot) {
        return NextResponse.json(
          { error: "Dados insuficientes para gerar o DANFE desta NF-e." },
          { status: 404 },
        );
      }

      const [issuer, settings, issuerAddr, items] = await Promise.all([
        getIssuerById(invoice.issuerId),
        getIssuerNfeSettings(invoice.issuerId),
        getPrimaryAddressForIssuer(invoice.issuerId),
        listProductInvoiceItems(invoice.id, ctx.companyId),
      ]);

      if (!issuer || !issuerAddr) {
        return NextResponse.json(
          { error: "Dados do emissor não disponíveis." },
          { status: 404 },
        );
      }

      pdfBuffer = await generateDanfePdf({
        environment: invoice.environment,
        status: invoice.status,
        series: invoice.series,
        number: invoice.number,
        accessKey: invoice.accessKey,
        natOp: invoice.natOp,
        protocol: invoice.protocol,
        authorizedAt: invoice.authorizedAt,
        issuedAt: invoice.issuedAt,
        emitter: {
          legalName: issuer.legalName,
          tradeName: issuer.tradeName,
          cnpj: issuer.cnpj,
          stateRegistration: issuer.stateRegistration ?? "",
          street: issuerAddr.street,
          number: issuerAddr.number || "S/N",
          complement: issuerAddr.complement,
          neighborhood: issuerAddr.neighborhood,
          city: issuerAddr.city,
          uf: issuerAddr.state,
          postalCode: issuerAddr.postalCode,
          phone: issuer.phone,
          crt: settings?.crt ?? 1,
        },
        recipient: invoice.recipientSnapshot,
        totals: invoice.totalsSnapshot,
        transport: invoice.transportSnapshot ?? null,
        billingDuplicates: invoice.billingDuplicatesSnapshot ?? [],
        items: items.map((it) => ({
          sku: it.sku,
          description: it.description,
          ncm: it.ncm,
          csosnOrCst: it.csosn || it.icmsCst || "102",
          cfop: it.cfop,
          unit: it.unit,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          totalPrice: Number(it.totalPrice),
          infAdProd: it.infAdProd,
        })),
        additionalInfo: invoice.additionalInfo,
      });
    }

    const pdfName = invoice.accessKey
      ? `DANFE-${invoice.accessKey}.pdf`
      : `DANFE-${invoice.number}.pdf`;

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${pdfName}"`,
        "cache-control": "private, max-age=300",
      },
    });
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Erro ao baixar arquivo NF-e." },
      { status: 500 },
    );
  }
}
