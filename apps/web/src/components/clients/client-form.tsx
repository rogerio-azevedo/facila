"use client";

import dynamic from "next/dynamic";
import { CheckCircle2Icon, Loader2Icon, MapPinIcon, SearchIcon } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  createClientWithAddressAction,
  updateClientWithAddressAction,
} from "@/actions/clients";
import { lookupCnpjAction } from "@/actions/cnpj";
import { geocodeAddressAction } from "@/actions/geocode";
import {
  AsyncCombobox,
  searchMunicipalitiesCombobox,
} from "@/components/issuers/async-combobox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  formatCep,
  formatCnpj,
  formatCpf,
  formatPhone,
} from "@/lib/format-document";
import {
  CLIENT_TAX_REGIME_OPTIONS,
  GOVERNMENT_ENTITY_TYPE_OPTIONS,
  type ClientTaxRegime,
} from "@/lib/nfse-tributacao-options";
import { isValidCnpj } from "@/lib/validate-document";
import type { ClientFormState } from "@/schemas/clients";

const AddressMap = dynamic(
  () => import("@/components/clients/address-map").then((m) => m.AddressMap),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-lg bg-muted" /> },
);

type ClientFields = {
  name: string;
  personType: "individual" | "organization";
  document: string;
  legalName: string;
  tradeName: string;
  stateRegistration: string;
  icmsTaxpayerIndicator: "taxpayer" | "exempt" | "non_taxpayer";
  municipalRegistration: string;
  taxRegime: ClientTaxRegime | "";
  governmentEntityType: "1" | "2" | "3" | "4" | "";
  email: string;
  financialEmail: string;
  billingEmails: string;
  batchBillingEnabled: boolean;
  defaultPaymentMethod:
    | "pix"
    | "boleto"
    | "transfer"
    | "cash"
    | "credit_card"
    | "debit_card"
    | "other"
    | "";
  defaultIssuerId: string;
  defaultBankAccountId: string;
  phone: string;
};

type SelectOption = {
  id: string;
  label: string;
};

type AddressFields = {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
  codMunicipioIbge: string;
};

type ClientFormProps = {
  mode: "create" | "edit";
  clientId?: string;
  issuerOptions?: SelectOption[];
  bankAccountOptions?: SelectOption[];
  initialClient?: Partial<ClientFields>;
  initialAddress?: Partial<AddressFields> & {
    latitude?: number;
    longitude?: number;
  };
};

const defaultClient: ClientFields = {
  name: "",
  personType: "individual",
  document: "",
  legalName: "",
  tradeName: "",
  stateRegistration: "",
  icmsTaxpayerIndicator: "non_taxpayer",
  municipalRegistration: "",
  taxRegime: "",
  governmentEntityType: "",
  email: "",
  financialEmail: "",
  billingEmails: "",
  batchBillingEnabled: true,
  defaultPaymentMethod: "",
  defaultIssuerId: "",
  defaultBankAccountId: "",
  phone: "",
};

const defaultAddress: AddressFields = {
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
  postalCode: "",
  codMunicipioIbge: "",
};

function isNextControlFlowError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_")
  );
}

function formatClientDocument(
  raw: string | undefined,
  personType: ClientFields["personType"],
): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return personType === "individual" ? formatCpf(digits) : formatCnpj(digits);
}

export function ClientForm({
  mode,
  clientId,
  issuerOptions = [],
  bankAccountOptions = [],
  initialClient,
  initialAddress,
}: ClientFormProps) {
  const initialPersonType = initialClient?.personType ?? defaultClient.personType;
  const [client, setClient] = useState<ClientFields>({
    ...defaultClient,
    ...initialClient,
    personType: initialPersonType,
    document: formatClientDocument(initialClient?.document, initialPersonType),
    phone: initialClient?.phone ? formatPhone(initialClient.phone) : "",
  });
  const [address, setAddress] = useState<AddressFields>({
    ...defaultAddress,
    ...initialAddress,
    postalCode: initialAddress?.postalCode ? formatCep(initialAddress.postalCode) : "",
  });
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(() =>
    typeof initialAddress?.latitude === "number" &&
    typeof initialAddress?.longitude === "number"
      ? { lat: initialAddress.latitude, lng: initialAddress.longitude }
      : null,
  );
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [formState, setFormState] = useState<ClientFormState>({});
  const [geocodeError, setGeocodeError] = useState<string | null>(null);
  const [editingMunicipality, setEditingMunicipality] = useState(false);
  const [cnpjLookupFeedback, setCnpjLookupFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [lookingUpCnpj, startCnpjLookup] = useTransition();
  const [pending, startTransition] = useTransition();
  const [geocoding, startGeocode] = useTransition();
  const lastAutoLookupCnpjRef = useRef<string>("");

  const isIndividual = client.personType === "individual";
  const isOrganization = !isIndividual;

  useEffect(() => {
    const zip = address.postalCode.replace(/\D/g, "");
    if (zip.length !== 8) return;

    const controller = new AbortController();
    fetch(`https://viacep.com.br/ws/${zip}/json/`, { signal: controller.signal })
      .then((res) => res.json())
      .then(
        (cep: {
          erro?: boolean;
          logradouro?: string;
          bairro?: string;
          localidade?: string;
          uf?: string;
          ibge?: string;
        }) => {
          if (cep.erro) return;
          const ibgeDigits = (cep.ibge ?? "").replace(/\D/g, "");
          setAddress((cur) => ({
            ...cur,
            street: cur.street || cep.logradouro || "",
            neighborhood: cur.neighborhood || cep.bairro || "",
            city: cur.city || cep.localidade || "",
            state: cur.state || cep.uf || "",
            codMunicipioIbge: cur.codMunicipioIbge || ibgeDigits,
          }));
        },
      )
      .catch(() => undefined);

    return () => controller.abort();
  }, [address.postalCode]);

  function updateClientField<K extends keyof ClientFields>(key: K, value: ClientFields[K]) {
    setClient((prev) => ({ ...prev, [key]: value }));
  }

  function updateAddressField<K extends keyof AddressFields>(key: K, value: AddressFields[K]) {
    setAddress((prev) => ({ ...prev, [key]: value }));
  }

  function runCnpjLookup(rawCnpj: string) {
    const digits = rawCnpj.replace(/\D/g, "");
    if (!isValidCnpj(digits)) {
      setCnpjLookupFeedback({
        tone: "error",
        text: "Digite um CNPJ válido com 14 dígitos para consultar.",
      });
      return;
    }

    lastAutoLookupCnpjRef.current = digits;
    setCnpjLookupFeedback(null);

    startCnpjLookup(async () => {
      try {
        const result = await lookupCnpjAction(digits);

        if (!result.success) {
          setCnpjLookupFeedback({ tone: "error", text: result.message });
          return;
        }

        const data = result.data;
        const suggestedDisplayName = data.tradeName || data.legalName;
        const suggestedTaxRegime: ClientTaxRegime =
          data.opSimpNac === "2"
            ? "mei"
            : data.opSimpNac === "3"
              ? "simples_nacional"
              : "lucro_presumido";

        setClient((prev) => ({
          ...prev,
          document: formatCnpj(data.cnpj),
          legalName: data.legalName || prev.legalName,
          tradeName: data.tradeName || prev.tradeName,
          name: prev.name || suggestedDisplayName,
          taxRegime: prev.taxRegime || suggestedTaxRegime,
          email: prev.email || data.email,
          phone: prev.phone || (data.phone ? formatPhone(data.phone) : ""),
        }));

        setAddress((prev) => ({
          ...prev,
          postalCode: data.address.postalCode ? formatCep(data.address.postalCode) : prev.postalCode,
          street: data.address.street || prev.street,
          number: data.address.number || prev.number,
          complement: data.address.complement || prev.complement,
          neighborhood: data.address.neighborhood || prev.neighborhood,
          city: data.address.city || prev.city,
          state: data.address.state || prev.state,
          codMunicipioIbge: data.address.codMunicipioIbge || prev.codMunicipioIbge,
        }));

        if (data.address.codMunicipioIbge) {
          setEditingMunicipality(false);
        }

        const municipalityPart = data.municipalityLabel ? ` · ${data.municipalityLabel}` : "";
        setCnpjLookupFeedback({
          tone: "success",
          text: `Dados carregados da Receita Federal — ${data.legalName} (${data.statusText}${municipalityPart}).`,
        });
      } catch (error) {
        if (isNextControlFlowError(error)) throw error;
        setCnpjLookupFeedback({
          tone: "error",
          text: "Não foi possível consultar o CNPJ agora. Tente novamente ou preencha manualmente.",
        });
      }
    });
  }

  function handlePersonTypeChange(nextType: ClientFields["personType"]) {
    setCnpjLookupFeedback(null);
    lastAutoLookupCnpjRef.current = "";

    setClient((prev) => {
      const digits = prev.document.replace(/\D/g, "");
      const formattedDoc = nextType === "individual" ? formatCpf(digits) : formatCnpj(digits);

      if (nextType === "individual") {
        return {
          ...prev,
          personType: nextType,
          document: formattedDoc,
          tradeName: "",
          icmsTaxpayerIndicator: "non_taxpayer",
          stateRegistration: "",
          municipalRegistration: "",
          taxRegime: "",
          governmentEntityType: "",
        };
      }

      return {
        ...prev,
        personType: nextType,
        document: formattedDoc,
      };
    });
  }

  function handleDocumentChange(raw: string) {
    const digits = raw.replace(/\D/g, "");
    const formatted = isIndividual ? formatCpf(digits) : formatCnpj(digits);
    updateClientField("document", formatted);

    if (
      isOrganization &&
      mode === "create" &&
      digits.length === 14 &&
      isValidCnpj(digits) &&
      digits !== lastAutoLookupCnpjRef.current
    ) {
      runCnpjLookup(digits);
    }
  }

  function handleIcmsIndicatorChange(nextIndicator: ClientFields["icmsTaxpayerIndicator"]) {
    setClient((prev) => ({
      ...prev,
      icmsTaxpayerIndicator: nextIndicator,
      stateRegistration: nextIndicator === "taxpayer" ? prev.stateRegistration : "",
    }));
  }

  function handleGeocode() {
    startGeocode(async () => {
      setGeocodeError(null);
      try {
        const result = await geocodeAddressAction({
          street: address.street,
          number: address.number,
          neighborhood: address.neighborhood,
          city: address.city,
          state: address.state,
          postalCode: address.postalCode,
        });
        if (result.error) {
          setGeocodeError(result.error);
          return;
        }
        if (result.lat !== undefined && result.lng !== undefined) {
          setCoords({ lat: result.lat, lng: result.lng });
          setFlyTarget({ lat: result.lat, lng: result.lng });
        }
      } catch (error) {
        if (isNextControlFlowError(error)) throw error;
        setGeocodeError("Não foi possível consultar o mapa agora. Tente novamente.");
      }
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      setFormState({});

      const effectiveDisplayName =
        client.name.trim() ||
        (isOrganization ? client.tradeName.trim() : "") ||
        client.legalName.trim();

      const payload = {
        client: {
          ...client,
          name: effectiveDisplayName,
          document: client.document.replace(/\D/g, ""),
          tradeName: isIndividual ? "" : client.tradeName,
          icmsTaxpayerIndicator: isIndividual ? "non_taxpayer" : client.icmsTaxpayerIndicator,
          stateRegistration:
            isIndividual || client.icmsTaxpayerIndicator !== "taxpayer"
              ? ""
              : client.stateRegistration,
          municipalRegistration: isIndividual ? "" : client.municipalRegistration,
          taxRegime: isIndividual ? "" : client.taxRegime,
          governmentEntityType:
            isIndividual || client.taxRegime !== "public_entity" ? "" : client.governmentEntityType,
        },
        address: {
          ...address,
          postalCode: address.postalCode.replace(/\D/g, ""),
          codMunicipioIbge: address.codMunicipioIbge.replace(/\D/g, ""),
          latitude: coords?.lat,
          longitude: coords?.lng,
          ownerType: "client" as const,
          type: "main" as const,
        },
      };

      try {
        if (mode === "create") {
          const result = await createClientWithAddressAction(payload);
          if (result?.errors) setFormState(result);
        } else if (clientId) {
          const result = await updateClientWithAddressAction(clientId, payload);
          if (result) {
            setFormState(result);
            if (result.success && result.coordinates) {
              const next = { lat: result.coordinates.latitude, lng: result.coordinates.longitude };
              setCoords(next);
              setFlyTarget(next);
            }
          }
        }
      } catch (error) {
        if (isNextControlFlowError(error)) throw error;
        setFormState({
          errors: {
            form: [
              "Não foi possível salvar o cliente agora. Atualize a página e tente novamente.",
            ],
          },
        });
      }
    });
  }

  const clientErrors = formState.errors?.client;
  const addressErrors = formState.errors?.address;
  const hasFieldErrors = Boolean(
    (clientErrors && Object.values(clientErrors).some((list) => (list?.length ?? 0) > 0)) ||
      (addressErrors && Object.values(addressErrors).some((list) => (list?.length ?? 0) > 0)),
  );
  const municipalityLabel =
    address.city && address.state ? `${address.city}/${address.state}` : "";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Dados do cliente</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="personType">Tipo de pessoa</Label>
            <Select
              value={client.personType}
              onValueChange={(v) => handlePersonTypeChange(v as ClientFields["personType"])}
            >
              <SelectTrigger id="personType">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="individual">Pessoa física</SelectItem>
                <SelectItem value="organization">Pessoa jurídica</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="document">{isIndividual ? "CPF" : "CNPJ"}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="document"
                value={client.document}
                onChange={(e) => handleDocumentChange(e.target.value)}
                placeholder={isIndividual ? "000.000.000-00" : "00.000.000/0000-00"}
                required
              />
              {isOrganization ? (
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  disabled={lookingUpCnpj || client.document.replace(/\D/g, "").length !== 14}
                  onClick={() => runCnpjLookup(client.document)}
                >
                  {lookingUpCnpj ? (
                    <>
                      <Loader2Icon className="size-4 animate-spin" />
                      Consultando…
                    </>
                  ) : (
                    <>
                      <SearchIcon className="size-4" />
                      Buscar CNPJ
                    </>
                  )}
                </Button>
              ) : null}
            </div>
            {clientErrors?.document?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          {isOrganization && cnpjLookupFeedback ? (
            <div
              className={
                cnpjLookupFeedback.tone === "success"
                  ? "flex items-start gap-2 rounded-md border border-success/30 bg-success-soft px-3 py-2 text-xs text-success md:col-span-2"
                  : "rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive md:col-span-2"
              }
            >
              {cnpjLookupFeedback.tone === "success" ? (
                <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0" />
              ) : null}
              <span>{cnpjLookupFeedback.text}</span>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="legalName">{isIndividual ? "Nome completo" : "Razão social"}</Label>
            <Input
              id="legalName"
              value={client.legalName}
              onChange={(e) => updateClientField("legalName", e.target.value)}
              required
            />
            {clientErrors?.legalName?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          {isOrganization ? (
            <div className="space-y-2">
              <Label htmlFor="tradeName">Nome fantasia</Label>
              <Input
                id="tradeName"
                value={client.tradeName}
                onChange={(e) => updateClientField("tradeName", e.target.value)}
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="name">Nome de exibição (opcional)</Label>
            <Input
              id="name"
              value={client.name}
              onChange={(e) => updateClientField("name", e.target.value)}
              placeholder={
                isIndividual
                  ? "Se vazio, usa o nome completo"
                  : "Se vazio, usa o nome fantasia ou razão social"
              }
            />
            {clientErrors?.name?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          {isOrganization ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="municipalRegistration">Inscrição municipal</Label>
                <Input
                  id="municipalRegistration"
                  value={client.municipalRegistration}
                  onChange={(e) => updateClientField("municipalRegistration", e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="icmsTaxpayerIndicator">Indicador ICMS</Label>
                <Select
                  value={client.icmsTaxpayerIndicator}
                  onValueChange={(v) =>
                    handleIcmsIndicatorChange(v as ClientFields["icmsTaxpayerIndicator"])
                  }
                >
                  <SelectTrigger id="icmsTaxpayerIndicator">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="non_taxpayer">Não contribuinte</SelectItem>
                    <SelectItem value="taxpayer">Contribuinte ICMS</SelectItem>
                    <SelectItem value="exempt">Isento de IE</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {client.icmsTaxpayerIndicator === "taxpayer" ? (
                <div className="space-y-2">
                  <Label htmlFor="stateRegistration">Inscrição estadual</Label>
                  <Input
                    id="stateRegistration"
                    value={client.stateRegistration}
                    onChange={(e) => updateClientField("stateRegistration", e.target.value)}
                  />
                </div>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="clientTaxRegime">Regime tributário (para retenções)</Label>
                <Select
                  value={client.taxRegime || "none"}
                  onValueChange={(v) => {
                    const nextRegime = v === "none" ? "" : (v as ClientTaxRegime);
                    setClient((prev) => ({
                      ...prev,
                      taxRegime: nextRegime,
                      governmentEntityType:
                        nextRegime === "public_entity" ? prev.governmentEntityType : "",
                    }));
                  }}
                >
                  <SelectTrigger id="clientTaxRegime">
                    <SelectValue placeholder="Não informado" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não informado</SelectItem>
                    {CLIENT_TAX_REGIME_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Tomadores do Simples/MEI têm dispensa automática da retenção de CSRF (4,65%).
                </p>
              </div>

              {client.taxRegime === "public_entity" ? (
                <div className="space-y-2">
                  <Label htmlFor="governmentEntityType">Esfera do órgão público (IBS/CBS)</Label>
                  <Select
                    value={client.governmentEntityType || "none"}
                    onValueChange={(v) =>
                      updateClientField(
                        "governmentEntityType",
                        v === "none" ? "" : (v as ClientFields["governmentEntityType"]),
                      )
                    }
                  >
                    <SelectTrigger id="governmentEntityType">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Não informado</SelectItem>
                      {GOVERNMENT_ENTITY_TYPE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="email">E-mail de cobrança</Label>
            <Input
              id="email"
              type="email"
              value={client.email}
              onChange={(e) => updateClientField("email", e.target.value)}
            />
            {clientErrors?.email?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">Telefone</Label>
            <Input
              id="phone"
              value={client.phone}
              onChange={(e) => updateClientField("phone", formatPhone(e.target.value))}
              placeholder="(00) 00000-0000"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Faturamento e cobrança</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="financialEmail">E-mail financeiro principal</Label>
            <Input
              id="financialEmail"
              type="email"
              value={client.financialEmail}
              onChange={(e) => updateClientField("financialEmail", e.target.value)}
              placeholder="financeiro@cliente.com.br"
            />
            {clientErrors?.financialEmail?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="billingEmails">E-mails adicionais de cobrança</Label>
            <Input
              id="billingEmails"
              value={client.billingEmails}
              onChange={(e) => updateClientField("billingEmails", e.target.value)}
              placeholder="Separe por vírgula: contas@..., fiscal@..."
            />
            {clientErrors?.billingEmails?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="defaultPaymentMethod">Forma de pagamento padrão</Label>
            <Select
              value={client.defaultPaymentMethod || "none"}
              onValueChange={(v) =>
                updateClientField(
                  "defaultPaymentMethod",
                  v === "none" ? "" : (v as ClientFields["defaultPaymentMethod"]),
                )
              }
            >
              <SelectTrigger id="defaultPaymentMethod">
                <SelectValue placeholder="Padrão da empresa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Não definida</SelectItem>
                <SelectItem value="boleto">Boleto / Pix Inter</SelectItem>
                <SelectItem value="pix">Pix</SelectItem>
                <SelectItem value="transfer">Transferência</SelectItem>
                <SelectItem value="credit_card">Cartão de crédito</SelectItem>
                <SelectItem value="debit_card">Cartão de débito</SelectItem>
                <SelectItem value="cash">Dinheiro</SelectItem>
                <SelectItem value="other">Outro</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="defaultIssuerId">Emissor NFS-e padrão</Label>
            <Select
              value={client.defaultIssuerId || "none"}
              onValueChange={(v) =>
                updateClientField("defaultIssuerId", v === "none" ? "" : v)
              }
            >
              <SelectTrigger id="defaultIssuerId">
                <SelectValue placeholder="Usar padrão da empresa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Usar padrão da empresa</SelectItem>
                {issuerOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="defaultBankAccountId">Conta bancária padrão</Label>
            <Select
              value={client.defaultBankAccountId || "none"}
              onValueChange={(v) =>
                updateClientField("defaultBankAccountId", v === "none" ? "" : v)
              }
            >
              <SelectTrigger id="defaultBankAccountId">
                <SelectValue placeholder="Usar conta padrão da empresa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Usar conta padrão da empresa</SelectItem>
                {bankAccountOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <label className="flex items-center gap-2 self-end pb-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={client.batchBillingEnabled}
              onChange={(e) => updateClientField("batchBillingEnabled", e.target.checked)}
              className="size-4 rounded border-input accent-primary"
            />
            Participa do faturamento em lote mensal
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Endereço</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="postalCode">CEP</Label>
              <Input
                id="postalCode"
                value={address.postalCode}
                onChange={(e) => updateAddressField("postalCode", formatCep(e.target.value))}
                placeholder="00000-000"
                required
              />
              {addressErrors?.postalCode?.map((err) => (
                <p key={err} className="text-sm text-destructive">
                  {err}
                </p>
              ))}
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="street">Logradouro</Label>
              <Input
                id="street"
                value={address.street}
                onChange={(e) => updateAddressField("street", e.target.value)}
                required
              />
              {addressErrors?.street?.map((err) => (
                <p key={err} className="text-sm text-destructive">
                  {err}
                </p>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="number">Número</Label>
              <Input
                id="number"
                value={address.number}
                onChange={(e) => updateAddressField("number", e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="complement">Complemento</Label>
              <Input
                id="complement"
                value={address.complement}
                onChange={(e) => updateAddressField("complement", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="neighborhood">Bairro</Label>
              <Input
                id="neighborhood"
                value={address.neighborhood}
                onChange={(e) => updateAddressField("neighborhood", e.target.value)}
                required
              />
              {addressErrors?.neighborhood?.map((err) => (
                <p key={err} className="text-sm text-destructive">
                  {err}
                </p>
              ))}
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="city">Cidade</Label>
              <Input
                id="city"
                value={address.city}
                onChange={(e) => updateAddressField("city", e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="state">UF</Label>
              <Input
                id="state"
                value={address.state}
                onChange={(e) => updateAddressField("state", e.target.value.toUpperCase())}
                maxLength={2}
                required
              />
            </div>
          </div>

          {editingMunicipality || Boolean(addressErrors?.codMunicipioIbge?.length) ? (
            <div className="space-y-2 rounded-md border bg-muted/30 p-3">
              <AsyncCombobox
                label="Município (IBGE)"
                placeholder="Busque por cidade ou código IBGE"
                value={address.codMunicipioIbge}
                displayValue={municipalityLabel}
                searchAction={searchMunicipalitiesCombobox}
                onSelect={(option) => {
                  const [selectedCity, selectedUf] = option.label.split("/");
                  setAddress((cur) => ({
                    ...cur,
                    codMunicipioIbge: option.value,
                    city: cur.city || selectedCity?.trim() || "",
                    state: cur.state || selectedUf?.trim().toUpperCase() || "",
                  }));
                  setEditingMunicipality(false);
                }}
                error={addressErrors?.codMunicipioIbge?.[0]}
              />
              {address.codMunicipioIbge && !addressErrors?.codMunicipioIbge?.length ? (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setEditingMunicipality(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              ) : null}
            </div>
          ) : address.codMunicipioIbge ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-foreground">
                <MapPinIcon className="size-3.5 shrink-0 text-primary" />
                <span className="text-muted-foreground">Município (IBGE):</span>
                <span className="font-medium">
                  {municipalityLabel || address.codMunicipioIbge}
                </span>
                <span className="font-mono text-muted-foreground">
                  · IBGE {address.codMunicipioIbge}
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setEditingMunicipality(true)}
              >
                Alterar
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <MapPinIcon className="size-3.5 shrink-0" />
                <span>
                  Código IBGE preenchido automaticamente pelo CEP
                  {isOrganization ? " ou CNPJ" : ""}.
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setEditingMunicipality(true)}
              >
                Selecionar manualmente
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={handleGeocode} disabled={geocoding}>
              {geocoding ? "Buscando..." : "Buscar no mapa"}
            </Button>
            {coords ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCoords(null);
                  setFlyTarget(null);
                }}
              >
                Limpar ponto
              </Button>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {coords
                ? "Localização marcada. Clique no mapa para ajustar."
                : "Sem localização marcada — será buscada automaticamente pelo endereço ao salvar, ou clique no mapa."}
            </p>
          </div>
          {geocodeError && <p className="text-sm text-destructive">{geocodeError}</p>}

          <AddressMap
            latitude={coords?.lat ?? null}
            longitude={coords?.lng ?? null}
            flyTarget={flyTarget}
            onMapClick={(next) => {
              setCoords(next);
              setFlyTarget(null);
            }}
          />
        </CardContent>
      </Card>

      {formState.errors?.form?.map((err) => (
        <p key={err} className="text-sm text-destructive">
          {err}
        </p>
      ))}
      {hasFieldErrors && !formState.errors?.form?.length ? (
        <p className="text-sm text-destructive">
          Revise os campos destacados acima antes de continuar.
        </p>
      ) : null}
      {formState.success && (
        <p className="text-sm text-success">Cliente atualizado com sucesso.</p>
      )}

      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : mode === "create" ? "Cadastrar cliente" : "Salvar alterações"}
      </Button>
    </form>
  );
}
