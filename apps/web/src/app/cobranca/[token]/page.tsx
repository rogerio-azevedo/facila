import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";

import { PublicInvoiceView } from "@/components/public/public-invoice-view";
import { formatCompetenceMonth } from "@/lib/billing";
import { parseNfseNumberFromAccessKey } from "@/lib/parse-nfse-access-key";
import { loadPublicReceivableByToken } from "@/server/billing/invoice-documents";

export const dynamic = "force-dynamic";

type PublicInvoicePageProps = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({
  params,
}: PublicInvoicePageProps): Promise<Metadata> {
  const { token } = await params;
  const loaded = await loadPublicReceivableByToken(token);

  return {
    title: loaded
      ? `2ª Via — ${loaded.company.name}`
      : "Cobrança não encontrada",
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function PublicInvoicePage({ params }: PublicInvoicePageProps) {
  const { token } = await params;
  const loaded = await loadPublicReceivableByToken(token);

  if (!loaded) {
    notFound();
  }

  const isOpen =
    loaded.receivable.status === "pending" ||
    loaded.receivable.status === "partially_paid";

  let pixQrDataUrl: string | null = null;
  if (isOpen && loaded.receivable.pixCopyPaste) {
    try {
      pixQrDataUrl = await QRCode.toDataURL(loaded.receivable.pixCopyPaste, {
        width: 220,
        margin: 1,
        color: {
          dark: "#003366",
          light: "#FFFFFF",
        },
      });
    } catch {
      pixQrDataUrl = null;
    }
  }

  const hasAuthorizedNfse = Boolean(
    loaded.invoice && loaded.invoice.status === "authorized",
  );
  const hasAuthorizedNfe = Boolean(
    loaded.productInvoice && loaded.productInvoice.status === "authorized",
  );

  return (
    <PublicInvoiceView
      token={token}
      company={loaded.company}
      client={loaded.client}
      invoice={{
        description: loaded.receivable.description,
        competenceLabel: formatCompetenceMonth(loaded.receivable.competenceDate),
        dueDateYmd: loaded.receivable.dueDate.toISOString().slice(0, 10),
        paymentDateYmd: loaded.receivable.paymentDate
          ? loaded.receivable.paymentDate.toISOString().slice(0, 10)
          : null,
        status: loaded.receivable.status,
        isOverdue: loaded.isOverdue,
        grossAmount: Number(loaded.receivable.amount),
        discountAmount: Number(loaded.receivable.unconditionalDiscount ?? 0),
        withheldTotal: Number(loaded.receivable.withheldTotal ?? 0),
        netAmount: loaded.netAmount,
        paidAmount:
          loaded.receivable.paidAmount !== null
            ? Number(loaded.receivable.paidAmount)
            : null,
        remainingAmount: loaded.remainingAmount,
        nossoNumero: loaded.receivable.nossoNumero,
        linhaDigitavel: loaded.receivable.linhaDigitavel,
        pixCopyPaste: loaded.receivable.pixCopyPaste,
        pixQrDataUrl,
        hasBoletoPdf: Boolean(loaded.receivable.boletoPdfKey),
        hasDanfsePdf: Boolean(
          hasAuthorizedNfse && (loaded.invoice?.danfseKey || loaded.invoice?.nfseXmlKey),
        ),
        hasNfseXml: Boolean(hasAuthorizedNfse && loaded.invoice?.nfseXmlKey),
        nfseNumber: hasAuthorizedNfse
          ? String(
              parseNfseNumberFromAccessKey(loaded.invoice?.accessKey) ??
                loaded.invoice?.dpsNumber ??
                "",
            )
          : null,
        nfseAccessKey: hasAuthorizedNfse ? (loaded.invoice?.accessKey ?? null) : null,
        hasDanfePdf: Boolean(hasAuthorizedNfe && loaded.productInvoice?.accessKey),
        hasNfeXml: Boolean(
          hasAuthorizedNfe &&
            (loaded.productInvoice?.nfeProcXmlKey || loaded.productInvoice?.signedXmlKey),
        ),
        nfeNumber: hasAuthorizedNfe
          ? `${loaded.productInvoice!.number} (Série ${loaded.productInvoice!.series})`
          : null,
      }}
    />
  );
}
