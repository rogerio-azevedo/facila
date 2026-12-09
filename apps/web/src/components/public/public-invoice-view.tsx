"use client";

import {
  AlertTriangleIcon,
  BarcodeIcon,
  CheckCircle2Icon,
  CheckIcon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  FileCode2Icon,
  FileTextIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { formatCnpj, formatCpf } from "@/lib/format-document";
import { formatLinhaDigitavel } from "@/lib/inter-helpers";

export type PublicInvoiceViewProps = {
  token: string;
  company: {
    name: string;
    legalName: string | null;
    document: string | null;
    email: string | null;
    phone: string | null;
    logoUrl: string | null;
  };
  client: {
    name: string;
    document: string;
  };
  invoice: {
    description: string;
    competenceLabel: string;
    dueDateYmd: string;
    paymentDateYmd: string | null;
    status: "pending" | "partially_paid" | "paid" | "canceled";
    isOverdue: boolean;
    grossAmount: number;
    discountAmount: number;
    withheldTotal: number;
    netAmount: number;
    paidAmount: number | null;
    remainingAmount: number;
    nossoNumero: string | null;
    linhaDigitavel: string | null;
    pixCopyPaste: string | null;
    pixQrDataUrl: string | null;
    hasBoletoPdf: boolean;
    hasDanfsePdf: boolean;
    hasNfseXml: boolean;
    nfseNumber: string | null;
    nfseAccessKey: string | null;
    hasDanfePdf?: boolean;
    hasNfeXml?: boolean;
    nfeNumber?: string | null;
  };
};

function formatTaxId(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 14) return formatCnpj(digits);
  if (digits.length === 11) return formatCpf(digits);
  return raw;
}

export function PublicInvoiceView({
  token,
  company,
  client,
  invoice,
}: PublicInvoiceViewProps) {
  const [copiedField, setCopiedField] = useState<"pix" | "linha" | null>(null);

  async function copyText(value: string, field: "pix" | "linha") {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((curr) => (curr === field ? null : curr));
      }, 2500);
    } catch {
      // ignore clipboard errors
    }
  }

  const isOpen = invoice.status === "pending" || invoice.status === "partially_paid";
  const formattedLinha = invoice.linhaDigitavel
    ? formatLinhaDigitavel(invoice.linhaDigitavel)
    : null;
  const companyDoc = formatTaxId(company.document);
  const clientDoc = formatTaxId(client.document);
  const hasDeductions = invoice.discountAmount > 0 || invoice.withheldTotal > 0;
  const safeLogoUrl =
    company.logoUrl && /^https?:\/\//i.test(company.logoUrl) ? company.logoUrl : null;

  const encodedToken = encodeURIComponent(token);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Cabeçalho institucional em Navy da marca */}
      <header className="border-b-4 border-sky bg-navy text-white">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {safeLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={safeLogoUrl}
                alt={company.name}
                className="max-h-11 max-w-[180px] rounded bg-white/95 object-contain p-1"
              />
            ) : null}
            <div>
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">
                {company.legalName || company.name}
              </h1>
              <p className="text-xs text-white/75">
                {[companyDoc ? `CNPJ/CPF ${companyDoc}` : null, company.email, company.phone]
                  .filter(Boolean)
                  .join(" · ") || "Portal de 2ª Via de Cobrança"}
              </p>
            </div>
          </div>

          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white">
            <ShieldCheckIcon className="size-3.5 text-sky" aria-hidden="true" />
            2ª Via Oficial
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:py-8">
        {/* Banner de Status */}
        {invoice.status === "paid" ? (
          <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success-soft p-4 text-success">
            <CheckCircle2Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Fatura paga</p>
              <p className="text-xs opacity-90">
                Pagamento confirmado
                {invoice.paymentDateYmd ? ` em ${formatDate(invoice.paymentDateYmd)}` : ""}
                {invoice.paidAmount !== null
                  ? ` no valor de ${formatCurrency(invoice.paidAmount)}`
                  : ""}
                . Você pode baixar os documentos fiscais abaixo quando precisar.
              </p>
            </div>
          </div>
        ) : invoice.status === "canceled" ? (
          <div className="flex items-start gap-3 rounded-xl border bg-muted p-4 text-muted-foreground">
            <XCircleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-foreground">Cobrança cancelada</p>
              <p className="text-xs">
                Esta cobrança foi cancelada pelo emissor e não deve ser paga.
              </p>
            </div>
          </div>
        ) : invoice.isOverdue ? (
          <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-destructive">
            <AlertTriangleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Fatura em atraso</p>
              <p className="text-xs opacity-90">
                Vencida em {formatDate(invoice.dueDateYmd)}. Caso já tenha efetuado o pagamento,
                desconsidere — a baixa bancária pode levar até 1 dia útil.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-primary/25 bg-accent/60 p-4 text-foreground">
            <ClockIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="font-semibold">Aguardando pagamento</p>
              <p className="text-xs text-muted-foreground">
                Vencimento em <strong>{formatDate(invoice.dueDateYmd)}</strong>. Utilize o QR Code
                Pix ou o boleto bancário abaixo.
              </p>
            </div>
          </div>
        )}

        {/* Resumo da Cobrança */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Fatura para {client.name}
                </p>
                <CardTitle className="mt-0.5 text-lg">{invoice.description}</CardTitle>
                {clientDoc ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">CPF/CNPJ: {clientDoc}</p>
                ) : null}
              </div>

              <div className="sm:text-right">
                <p className="text-xs text-muted-foreground">
                  {invoice.status === "partially_paid" ? "Saldo a pagar" : "Valor líquido"}
                </p>
                <p className="font-mono text-2xl font-bold text-primary tabular-nums">
                  {formatCurrency(
                    invoice.status === "partially_paid"
                      ? invoice.remainingAmount
                      : invoice.netAmount,
                  )}
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-3 border-t pt-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Competência</p>
                <p className="font-medium">{invoice.competenceLabel}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Vencimento</p>
                <p className="font-medium">{formatDate(invoice.dueDateYmd)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  {invoice.nfeNumber ? "NF-e (Produto)" : "NFS-e"}
                </p>
                <p className="font-medium">
                  {invoice.nfeNumber
                    ? `Nº ${invoice.nfeNumber}`
                    : invoice.nfseNumber
                      ? `Nº ${invoice.nfseNumber}`
                      : "—"}
                </p>
              </div>
            </div>

            {hasDeductions ? (
              <div className="rounded-lg border bg-muted/40 p-3 text-xs">
                <div className="flex justify-between py-0.5">
                  <span className="text-muted-foreground">Valor bruto dos serviços</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(invoice.grossAmount)}
                  </span>
                </div>
                {invoice.discountAmount > 0 ? (
                  <div className="flex justify-between py-0.5">
                    <span className="text-muted-foreground">Desconto incondicionado</span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrency(invoice.discountAmount)}
                    </span>
                  </div>
                ) : null}
                {invoice.withheldTotal > 0 ? (
                  <div className="flex justify-between py-0.5">
                    <span className="text-muted-foreground">
                      Retenções tributárias (NFS-e)
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatCurrency(invoice.withheldTotal)}
                    </span>
                  </div>
                ) : null}
                <div className="mt-1 flex justify-between border-t pt-1 font-semibold text-foreground">
                  <span>Valor líquido da cobrança</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(invoice.netAmount)}
                  </span>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Formas de pagamento (somente quando em aberto) */}
        {isOpen && (invoice.pixCopyPaste || formattedLinha) ? (
          <div className="grid gap-4 md:grid-cols-2">
            {invoice.pixCopyPaste ? (
              <Card className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <QrCodeIcon className="size-4 text-primary" aria-hidden="true" />
                    Pagar com Pix
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {invoice.pixQrDataUrl ? (
                    <div className="flex justify-center rounded-lg border bg-white p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={invoice.pixQrDataUrl}
                        alt="QR Code Pix para pagamento"
                        width={200}
                        height={200}
                        className="size-48"
                      />
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">Pix Copia e Cola</p>
                    <div className="max-h-20 overflow-y-auto rounded-md border bg-muted/50 p-2 font-mono text-[11px] break-all text-foreground">
                      {invoice.pixCopyPaste}
                    </div>
                    <Button
                      type="button"
                      className="w-full"
                      onClick={() => copyText(invoice.pixCopyPaste!, "pix")}
                    >
                      {copiedField === "pix" ? (
                        <>
                          <CheckIcon className="mr-1.5 size-4" aria-hidden="true" />
                          Código Pix copiado!
                        </>
                      ) : (
                        <>
                          <CopyIcon className="mr-1.5 size-4" aria-hidden="true" />
                          Copiar código Pix
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {formattedLinha ? (
              <Card className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <BarcodeIcon className="size-4 text-primary" aria-hidden="true" />
                    Boleto Bancário
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">Linha digitável</p>
                    <div className="rounded-md border bg-muted/50 p-3 font-mono text-xs break-all text-foreground">
                      {formattedLinha}
                    </div>
                    {invoice.nossoNumero ? (
                      <p className="text-xs text-muted-foreground">
                        Nosso Número: <span className="font-mono">{invoice.nossoNumero}</span>
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => copyText(formattedLinha, "linha")}
                    >
                      {copiedField === "linha" ? (
                        <>
                          <CheckIcon className="mr-1.5 size-4" aria-hidden="true" />
                          Linha digitável copiada!
                        </>
                      ) : (
                        <>
                          <CopyIcon className="mr-1.5 size-4" aria-hidden="true" />
                          Copiar linha digitável
                        </>
                      )}
                    </Button>

                    {invoice.hasBoletoPdf ? (
                      <Button asChild className="w-full">
                        <a
                          href={`/api/public/invoices/${encodedToken}/boleto.pdf`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <DownloadIcon className="mr-1.5 size-4" aria-hidden="true" />
                          Baixar Boleto (PDF)
                        </a>
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>
        ) : null}

        {/* Documentos Fiscais e Comprovantes */}
        {invoice.hasBoletoPdf ||
        invoice.hasDanfsePdf ||
        invoice.hasNfseXml ||
        invoice.hasDanfePdf ||
        invoice.hasNfeXml ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Documentos disponíveis</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2.5">
              {invoice.hasBoletoPdf ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/api/public/invoices/${encodedToken}/boleto.pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <DownloadIcon className="mr-1.5 size-4" aria-hidden="true" />
                    Boleto Bancário (PDF)
                  </a>
                </Button>
              ) : null}

              {invoice.hasDanfsePdf ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/api/public/invoices/${encodedToken}/danfse.pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileTextIcon className="mr-1.5 size-4" aria-hidden="true" />
                    Nota Fiscal — DANFSe (PDF)
                  </a>
                </Button>
              ) : null}

              {invoice.hasNfseXml ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/api/public/invoices/${encodedToken}/nfse.xml`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileCode2Icon className="mr-1.5 size-4" aria-hidden="true" />
                    XML da NFS-e
                  </a>
                </Button>
              ) : null}

              {invoice.hasDanfePdf ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/api/public/invoices/${encodedToken}/danfe.pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileTextIcon className="mr-1.5 size-4" aria-hidden="true" />
                    DANFE — NF-e (PDF)
                  </a>
                </Button>
              ) : null}

              {invoice.hasNfeXml ? (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/api/public/invoices/${encodedToken}/nfe.xml`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <FileCode2Icon className="mr-1.5 size-4" aria-hidden="true" />
                    XML da NF-e
                  </a>
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <footer className="pb-6 text-center text-xs text-muted-foreground">
          <p>
            Dúvidas sobre esta cobrança? Entre em contato com{" "}
            <strong className="text-foreground">{company.name}</strong>
            {company.email ? ` (${company.email})` : ""}.
          </p>
          <p className="mt-1 opacity-75">2ª via gerada com segurança pelo Facila ERP</p>
        </footer>
      </main>
    </div>
  );
}
