"use client";

import type { ServiceOrderStatus } from "@facila/shared";
import {
  CheckCircle2Icon,
  CpuIcon,
  ExternalLinkIcon,
  MapPinIcon,
  SendIcon,
  ShieldCheckIcon,
  WrenchIcon,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { submitPublicAssetQrTicketAction } from "@/actions/service-orders";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  serviceOrderStatusBadgeClasses,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";

type Props = {
  qrToken: string;
  company: {
    name: string;
    legalName: string | null;
    phone: string | null;
    email: string | null;
    logoUrl: string | null;
  };
  asset: {
    name: string;
    brand: string | null;
    modelName: string | null;
    serialNumber: string | null;
    imeiOrMac: string | null;
    ownershipType: string;
    installedAt: string | null;
    warrantyEndsAt: string | null;
    canOpenTicket: boolean;
  };
  clientName: string | null;
  addressLabel: string | null;
  recentOrders: Array<{
    id: string;
    code: string;
    title: string;
    status: ServiceOrderStatus;
    customerSummary: string | null;
    createdAt: string;
  }>;
};

function formatYmdBr(ymd: string | null): string | null {
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

export function PublicAssetQrPortal({
  qrToken,
  company,
  asset,
  clientName,
  addressLabel,
  recentOrders,
}: Props) {
  const [isPending, startTransition] = useTransition();
  const [requesterName, setRequesterName] = useState("");
  const [requesterPhone, setRequesterPhone] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"normal" | "high" | "urgent">("normal");
  const [error, setError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<{
    code: string;
    publicToken: string;
  } | null>(null);

  const safeLogoUrl =
    company.logoUrl && /^https?:\/\//i.test(company.logoUrl) ? company.logoUrl : null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await submitPublicAssetQrTicketAction({
        qrToken,
        requesterName,
        requesterPhone: requesterPhone.trim() || null,
        description,
        priority,
      });

      if (res.error) {
        setError(res.error);
        return;
      }

      if (res.code && res.publicToken) {
        setCreatedOrder({ code: res.code, publicToken: res.publicToken });
      }
    });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b-4 border-sky bg-navy text-white">
        <div className="mx-auto flex max-w-2xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {safeLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={safeLogoUrl}
                alt={company.name}
                className="max-h-11 max-w-[160px] rounded bg-white/95 object-contain p-1"
              />
            ) : null}
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                {company.legalName || company.name}
              </h1>
              <p className="text-xs text-sky">
                Autoatendimento Técnico via QR Code
              </p>
            </div>
          </div>

          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white">
            <ShieldCheckIcon className="h-3.5 w-3.5 text-sky" />
            Equipamento Identificado
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        {/* Identificação do Equipamento */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-navy">
              <CpuIcon className="h-4 w-4 text-primary" />
              {asset.name}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="grid gap-2 text-xs sm:grid-cols-2">
              {asset.brand || asset.modelName ? (
                <div>
                  <span className="text-muted-foreground">Marca / Modelo: </span>
                  <strong className="text-foreground">
                    {[asset.brand, asset.modelName].filter(Boolean).join(" ")}
                  </strong>
                </div>
              ) : null}
              {asset.serialNumber ? (
                <div>
                  <span className="text-muted-foreground">Número de Série: </span>
                  <strong className="font-mono text-foreground">{asset.serialNumber}</strong>
                </div>
              ) : null}
              {asset.installedAt ? (
                <div>
                  <span className="text-muted-foreground">Instalação: </span>
                  <strong className="text-foreground">
                    {formatYmdBr(asset.installedAt)}
                  </strong>
                </div>
              ) : null}
              {asset.warrantyEndsAt ? (
                <div>
                  <span className="text-muted-foreground">Garantia até: </span>
                  <strong className="text-foreground">
                    {formatYmdBr(asset.warrantyEndsAt)}
                  </strong>
                </div>
              ) : null}
            </div>

            {clientName ? (
              <p className="pt-1 text-xs text-muted-foreground">
                Cliente: <strong className="text-foreground">{clientName}</strong>
              </p>
            ) : null}
            {addressLabel ? (
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <MapPinIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{addressLabel}</span>
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Formulário de Abertura Rápida de Chamado */}
        {createdOrder ? (
          <Card className="border-2 border-primary bg-sky/15">
            <CardContent className="space-y-4 p-6 text-center">
              <CheckCircle2Icon className="mx-auto h-10 w-10 text-success" />
              <div>
                <h2 className="text-lg font-bold text-navy">
                  Chamado {createdOrder.code} aberto com sucesso!
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Nossa central técnica já recebeu sua solicitação com o equipamento e endereço identificados automaticamente.
                </p>
              </div>
              <Button asChild className="gap-1.5">
                <Link href={`/os/${createdOrder.publicToken}`}>
                  <ExternalLinkIcon className="h-4 w-4" />
                  Acompanhar Atendimento em Tempo Real
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : asset.canOpenTicket ? (
          <Card className="border-primary/30">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <WrenchIcon className="h-4 w-4 text-primary" />
                Abrir Chamado Técnico para Este Equipamento
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="reqName">Seu nome *</Label>
                    <Input
                      id="reqName"
                      value={requesterName}
                      onChange={(e) => setRequesterName(e.target.value)}
                      placeholder="Ex.: João Silva (Portaria)"
                      required
                      disabled={isPending}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="reqPhone">WhatsApp / Telefone</Label>
                    <Input
                      id="reqPhone"
                      value={requesterPhone}
                      onChange={(e) => setRequesterPhone(e.target.value)}
                      placeholder="(27) 99999-9999"
                      disabled={isPending}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reqDesc">O que está acontecendo? *</Label>
                  <textarea
                    id="reqDesc"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex.: Câmera sem imagem desde ontem à noite / central apitando falha de bateria..."
                    required
                    disabled={isPending}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label>Urgência</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { v: "normal", label: "Normal" },
                        { v: "high", label: "Alta" },
                        { v: "urgent", label: "Urgente" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => setPriority(opt.v)}
                        className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                          priority === opt.v
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {error ? (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                    {error}
                  </p>
                ) : null}

                <Button type="submit" disabled={isPending} className="w-full gap-1.5">
                  <SendIcon className="h-4 w-4" />
                  {isPending ? "Abrindo chamado..." : "Abrir Chamado Técnico"}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-4 text-sm text-muted-foreground">
              Este equipamento ainda não está vinculado a um local de atendimento ativo. Entre em contato com{" "}
              <strong className="text-foreground">{company.name}</strong>
              {company.phone ? ` pelo telefone ${company.phone}` : ""}.
            </CardContent>
          </Card>
        )}

        {/* Últimas Manutenções Públicas */}
        {recentOrders.length > 0 ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm text-navy">
                Histórico Recente de Manutenções
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recentOrders.map((o) => (
                <div
                  key={o.id}
                  className="rounded-lg border border-border bg-muted/20 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-navy">{o.code}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${serviceOrderStatusBadgeClasses[o.status]}`}
                    >
                      {serviceOrderStatusLabels[o.status]}
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-foreground">{o.title}</p>
                  {o.customerSummary ? (
                    <p className="mt-1 text-muted-foreground">{o.customerSummary}</p>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
