"use client";

import { ArrowLeftIcon, ExternalLinkIcon, PrinterIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

type Props = {
  companyName: string;
  companyPhone: string | null;
  assetName: string;
  serialNumber: string | null;
  clientName: string | null;
  qrUrl: string;
  qrDataUrl: string;
};

export function AssetQrLabelPrint({
  companyName,
  companyPhone,
  assetName,
  serialNumber,
  clientName,
  qrUrl,
  qrDataUrl,
}: Props) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="outline" size="sm" asChild className="gap-1.5">
          <Link href="/assets">
            <ArrowLeftIcon className="h-4 w-4" />
            Voltar para Ativos
          </Link>
        </Button>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild className="gap-1.5">
            <a href={qrUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon className="h-4 w-4" />
              Testar Portal QR
            </a>
          </Button>
          <Button size="sm" onClick={() => window.print()} className="gap-1.5">
            <PrinterIcon className="h-4 w-4" />
            Imprimir Etiqueta
          </Button>
        </div>
      </div>

      {/* Etiqueta adesiva de alto contraste pronta para impressão */}
      <div className="mx-auto max-w-md rounded-xl border-2 border-navy bg-white p-5 text-navy shadow-sm print:shadow-none">
        <div className="flex items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrDataUrl}
            alt="QR Code de suporte do equipamento"
            className="h-32 w-32 shrink-0 rounded border border-border p-1"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
              {companyName}
            </p>
            <h2 className="text-base font-extrabold leading-tight text-navy">
              {assetName}
            </h2>
            {serialNumber ? (
              <p className="font-mono text-xs font-semibold text-foreground">
                S/N: {serialNumber}
              </p>
            ) : null}
            {clientName ? (
              <p className="truncate text-xs text-muted-foreground">{clientName}</p>
            ) : null}
            <p className="pt-1 text-[11px] font-semibold text-navy">
              Escaneie o QR Code para abrir chamado técnico em 30 segundos.
            </p>
            {companyPhone ? (
              <p className="text-[11px] text-muted-foreground">
                Suporte: {companyPhone}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
