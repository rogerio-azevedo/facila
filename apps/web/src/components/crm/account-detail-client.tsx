"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  Building2Icon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  Loader2Icon,
  MapPinIcon,
  MessageCircleIcon,
  NavigationIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  UserPlusIcon,
} from "lucide-react";

import { lookupCnpjAction } from "@/actions/cnpj";
import {
  resolvePendingClientRegistrationAction,
  updateCrmAccountAction,
} from "@/actions/crm-accounts";
import { archiveCrmContactAction, createCrmContactAction } from "@/actions/crm-contacts";
import { saveCrmLocationAction } from "@/actions/crm-locations";
import { createCrmOpportunityForAccountAction } from "@/actions/crm-opportunities";
import { ActivityQuickBar } from "@/components/crm/activity-quick-bar";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  buildGoogleMapsDirectionsUrl,
  buildWhatsappUrl,
  CRM_SALE_TYPE_LABELS,
} from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import type { Client360Summary } from "@/server/crm/erp-handoff-service";

type AccountDetailClientProps = {
  account: {
    id: string;
    name: string;
    tradeName: string | null;
    normalizedDocument: string | null;
    clientId: string | null;
    origin: string;
    segment: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    notes: string | null;
  };
  contacts: Array<{
    id: string;
    name: string;
    roleTitle: string | null;
    phone: string | null;
    email: string | null;
    isPrimary: boolean;
  }>;
  location: {
    label: string;
    street: string | null;
    number: string | null;
    complement: string | null;
    neighborhood: string | null;
    city: string | null;
    state: string | null;
    postalCode: string | null;
    latitude: number | null;
    longitude: number | null;
    geocodeStatus: string;
  } | null;
  opportunities: Array<{
    id: string;
    title: string;
    status: "open" | "won" | "lost";
    stageName: string;
    saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
    estimatedOneTimeAmount: number | null;
    estimatedMrrAmount: number | null;
    conversionStatus: string;
  }>;
  client360: Client360Summary | null;
};

export function AccountDetailClient({
  account,
  contacts,
  location,
  opportunities,
  client360,
}: AccountDetailClientProps) {
  const [isPending, startTransition] = useTransition();
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dados da conta
  const [name, setName] = useState(account.name);
  const [tradeName, setTradeName] = useState(account.tradeName ?? "");
  const [document, setDocument] = useState(account.normalizedDocument ?? "");
  const [phone, setPhone] = useState(account.phone ?? "");
  const [email, setEmail] = useState(account.email ?? "");
  const [segment, setSegment] = useState(account.segment ?? "");
  const [notes, setNotes] = useState(account.notes ?? "");

  // Novo contato
  const [contactName, setContactName] = useState("");
  const [contactRole, setContactRole] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  // Endereço de visita
  const [street, setStreet] = useState(location?.street ?? "");
  const [number, setNumber] = useState(location?.number ?? "");
  const [neighborhood, setNeighborhood] = useState(location?.neighborhood ?? "");
  const [city, setCity] = useState(location?.city ?? "");
  const [state, setState] = useState(location?.state ?? "");
  const [postalCode, setPostalCode] = useState(location?.postalCode ?? "");

  // Nova oportunidade rápida
  const [newOppTitle, setNewOppTitle] = useState("");

  const hasPendingWon = opportunities.some(
    (o) => o.status === "won" && o.conversionStatus === "pending_registration",
  );

  async function handleLookupCnpj() {
    const digits = document.replace(/\D/g, "");
    if (digits.length !== 14) {
      setError("Informe um CNPJ com 14 dígitos.");
      return;
    }
    setCnpjLoading(true);
    setError(null);
    try {
      const res = await lookupCnpjAction(digits);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setName(res.data.legalName);
      if (res.data.tradeName) setTradeName(res.data.tradeName);
      if (res.data.phone && !phone) setPhone(res.data.phone);
      if (res.data.email && !email) setEmail(res.data.email);
      if (res.data.address) {
        setStreet(res.data.address.street ?? "");
        setNumber(res.data.address.number ?? "");
        setNeighborhood(res.data.address.neighborhood ?? "");
        setCity(res.data.address.city ?? "");
        setState(res.data.address.state ?? "");
        setPostalCode(res.data.address.postalCode ?? "");
      }
      setFeedback("Dados preenchidos pela base pública do CNPJ. Clique em Salvar.");
    } finally {
      setCnpjLoading(false);
    }
  }

  function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await updateCrmAccountAction(account.id, {
        name,
        tradeName: tradeName.trim() || null,
        document: document.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        origin: account.origin,
        segment: segment.trim() || null,
        notes: notes.trim() || null,
      });
      if (!res.success) setError(res.error);
      else setFeedback("Ficha comercial atualizada!");
    });
  }

  function handleLinkClientNow() {
    if (!document.trim()) {
      setError("Informe um CPF ou CNPJ válido antes de vincular ao ERP.");
      return;
    }
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await resolvePendingClientRegistrationAction({
        accountId: account.id,
        document,
        legalName: name,
        tradeName: tradeName || null,
        email: email || null,
        phone: phone || null,
      });
      if (!res.success) setError(res.error);
      else setFeedback("Cliente ERP vinculado com sucesso!");
    });
  }

  function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!contactName.trim()) return;
    startTransition(async () => {
      const res = await createCrmContactAction({
        accountId: account.id,
        name: contactName.trim(),
        roleTitle: contactRole.trim() || null,
        phone: contactPhone.trim() || null,
        email: contactEmail.trim() || null,
        isPrimary: contacts.length === 0,
      });
      if (!res.success) setError(res.error);
      else {
        setContactName("");
        setContactRole("");
        setContactPhone("");
        setContactEmail("");
      }
    });
  }

  function handleSaveLocation(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    startTransition(async () => {
      const res = await saveCrmLocationAction({
        accountId: account.id,
        label: "Visita",
        street: street.trim() || null,
        number: number.trim() || null,
        neighborhood: neighborhood.trim() || null,
        city: city.trim() || null,
        state: state.trim() || null,
        postalCode: postalCode.trim() || null,
        isPrimary: true,
      });
      if (!res.success) setError(res.error);
      else
        setFeedback(
          res.latitude !== null
            ? "Endereço de visita salvo e localizado no mapa!"
            : "Endereço salvo (localização aproximada/pendente no mapa).",
        );
    });
  }

  function handleNewOpportunity(e: React.FormEvent) {
    e.preventDefault();
    if (!newOppTitle.trim()) return;
    startTransition(async () => {
      const res = await createCrmOpportunityForAccountAction({
        accountId: account.id,
        title: newOppTitle.trim(),
        saleType: "product",
        origin: account.origin,
      });
      if (!res.success) setError(res.error);
      else {
        setNewOppTitle("");
        setFeedback("Nova negociação criada para esta conta!");
      }
    });
  }

  const directionsUrl = buildGoogleMapsDirectionsUrl({
    latitude: location?.latitude,
    longitude: location?.longitude,
    addressLabel: [street, number, neighborhood, city, state].filter(Boolean).join(", "),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title={account.tradeName || account.name}
        description={
          account.clientId
            ? "Ficha Comercial 360° vinculada ao Cliente ERP"
            : "Ficha Comercial de Prospect (ainda sem vínculo ERP)"
        }
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm">
                <ArrowLeftIcon className="mr-1.5 size-4" />
                CRM
              </Link>
            </Button>
            {account.clientId ? (
              <Button size="sm" asChild>
                <Link href={`/clients/${account.clientId}`}>
                  <Building2Icon className="mr-1.5 size-4" />
                  Cadastro ERP
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      {error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-xs font-medium text-destructive">
          {error}
        </div>
      ) : null}
      {feedback ? (
        <div className="rounded-lg border border-success/30 bg-success-soft px-4 py-2 text-xs font-medium text-success">
          {feedback}
        </div>
      ) : null}

      {/* Visão 360° do ERP (via de mão dupla) */}
      {client360 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Contratos Ativos
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-foreground">
                {client360.activeContractsCount}
              </p>
              <p className="text-xs text-primary">
                MRR {formatCurrency(client360.activeContractsMrr)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Equipamentos / Ativos
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-foreground">
                {client360.assetsCount}
              </p>
              <p className="text-xs text-muted-foreground">Unidades vinculadas ao cliente</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Pedidos &amp; OS
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-foreground">
                {client360.salesOrdersCount} · {client360.serviceOrdersCount}
              </p>
              <p className="text-xs text-muted-foreground">Pedidos de venda · Ordens de serviço</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Saúde Financeira
              </p>
              <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold">
                {client360.paymentHealth === "overdue" ? (
                  <span className="inline-flex items-center gap-1 text-destructive">
                    <AlertTriangleIcon className="size-4" />
                    {client360.overdueCount} título(s) vencido(s)
                  </span>
                ) : client360.paymentHealth === "ok" ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <CheckCircle2Icon className="size-4" />
                    Adimplente
                  </span>
                ) : (
                  <span className="text-muted-foreground">Sem títulos emitidos</span>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Coluna Esquerda: Cadastro + Endereço de Visita */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Dados da Ficha Comercial</CardTitle>
              <CardDescription>
                Separada do cadastro fiscal até o vínculo por CPF/CNPJ.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveAccount} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Razão social / Nome *</Label>
                    <Input value={name} onChange={(e) => setName(e.target.value)} required />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Nome fantasia</Label>
                    <Input value={tradeName} onChange={(e) => setTradeName(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">CPF ou CNPJ</Label>
                    <div className="flex gap-1.5">
                      <Input
                        value={document}
                        onChange={(e) => setDocument(e.target.value)}
                        placeholder="Opcional para prospect"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleLookupCnpj}
                        disabled={cnpjLoading}
                      >
                        {cnpjLoading ? (
                          <Loader2Icon className="size-4 animate-spin" />
                        ) : (
                          <SearchIcon className="size-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Segmento</Label>
                    <Input
                      value={segment}
                      onChange={(e) => setSegment(e.target.value)}
                      placeholder="Ex.: Condomínio, Supermercado, Clínica..."
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">WhatsApp / Telefone</Label>
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">E-mail comercial</Label>
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Notas comerciais</Label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full rounded-md border bg-background px-3 py-1.5 text-xs"
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  {!account.clientId && (hasPendingWon || document.replace(/\D/g, "").length >= 11) ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isPending}
                      onClick={handleLinkClientNow}
                    >
                      Vincular / Criar Cliente no ERP
                    </Button>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" size="sm" disabled={isPending}>
                    Salvar ficha
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Endereço de Visita (para Mapa) */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div>
                <CardTitle className="flex items-center gap-1.5 text-sm">
                  <MapPinIcon className="size-4 text-primary" />
                  Endereço de Visita (Mapa)
                </CardTitle>
                <CardDescription>
                  Status no mapa: {location?.geocodeStatus ?? "não cadastrado"}
                </CardDescription>
              </div>
              {directionsUrl ? (
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" asChild>
                  <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                    <NavigationIcon className="size-3" />
                    Abrir Rotas
                  </a>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveLocation} className="space-y-2.5">
                <div className="grid gap-2.5 sm:grid-cols-4">
                  <Input
                    placeholder="Rua / Av."
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="sm:col-span-3"
                  />
                  <Input
                    placeholder="Número"
                    value={number}
                    onChange={(e) => setNumber(e.target.value)}
                  />
                  <Input
                    placeholder="Bairro"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="sm:col-span-2"
                  />
                  <Input
                    placeholder="Cidade"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                  <Input
                    placeholder="UF"
                    maxLength={2}
                    value={state}
                    onChange={(e) => setState(e.target.value.toUpperCase())}
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" variant="outline" disabled={isPending}>
                    Salvar &amp; localizar no mapa
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <ActivityQuickBar accountId={account.id} phone={account.phone} />
        </div>

        {/* Coluna Direita: Oportunidades + Contatos */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Negociações ({opportunities.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {opportunities.map((opp) => (
                <Link
                  key={opp.id}
                  href={`/crm/opportunities/${opp.id}`}
                  className="block rounded-md border bg-muted/20 p-2.5 text-xs transition hover:border-primary/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{opp.title}</span>
                    <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-semibold border">
                      {opp.stageName}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {CRM_SALE_TYPE_LABELS[opp.saleType]}
                    {opp.estimatedOneTimeAmount
                      ? ` · ${formatCurrency(opp.estimatedOneTimeAmount)}`
                      : ""}
                    {opp.estimatedMrrAmount
                      ? ` · ${formatCurrency(opp.estimatedMrrAmount)}/mês`
                      : ""}
                  </p>
                </Link>
              ))}

              <form onSubmit={handleNewOpportunity} className="flex gap-1.5 pt-2 border-t">
                <Input
                  value={newOppTitle}
                  onChange={(e) => setNewOppTitle(e.target.value)}
                  placeholder="Nova oportunidade para esta conta..."
                  className="h-8 text-xs"
                />
                <Button type="submit" size="sm" className="h-8 shrink-0 px-2.5" disabled={isPending}>
                  <PlusIcon className="size-3.5" />
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <UserPlusIcon className="size-4 text-primary" />
                Contatos ({contacts.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {contacts.map((c) => {
                const waUrl = buildWhatsappUrl(c.phone);
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">
                        {c.name}
                        {c.roleTitle ? (
                          <span className="font-normal text-muted-foreground"> · {c.roleTitle}</span>
                        ) : null}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {[c.phone, c.email].filter(Boolean).join(" · ") || "Sem canal"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {waUrl ? (
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" asChild>
                          <a href={waUrl} target="_blank" rel="noopener noreferrer">
                            <MessageCircleIcon className="size-3.5 text-success" />
                          </a>
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          startTransition(async () => {
                            await archiveCrmContactAction(c.id, account.id);
                          })
                        }
                      >
                        <Trash2Icon className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}

              <form onSubmit={handleAddContact} className="space-y-2 border-t pt-2.5">
                <Input
                  placeholder="Nome do contato *"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <Input
                    placeholder="Cargo"
                    value={contactRole}
                    onChange={(e) => setContactRole(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Input
                    placeholder="WhatsApp / Tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <Input
                  type="email"
                  placeholder="E-mail"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button type="submit" size="sm" variant="outline" className="h-8 w-full text-xs" disabled={isPending}>
                  Adicionar contato
                </Button>
              </form>
            </CardContent>
          </Card>

          {account.clientId ? (
            <Card>
              <CardContent className="p-3 text-xs">
                <Link
                  href={`/clients/${account.clientId}`}
                  className="flex items-center justify-between font-medium text-primary hover:underline"
                >
                  <span>Abrir contratos, títulos e notas no ERP</span>
                  <ExternalLinkIcon className="size-3.5" />
                </Link>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
