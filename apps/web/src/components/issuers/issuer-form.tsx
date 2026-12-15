"use client";

import dynamic from "next/dynamic";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronUpIcon,
  Loader2Icon,
  MapPinIcon,
  PencilIcon,
  SearchIcon,
  SparklesIcon,
} from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";

import { lookupCnpjAction, type PublicCnpjCnae } from "@/actions/cnpj";
import { geocodeAddressAction } from "@/actions/geocode";
import {
  createIssuerWithAddressAction,
  updateIssuerWithAddressAction,
} from "@/actions/issuers";
import {
  AsyncCombobox,
  CnaeCombobox,
  searchMunicipalitiesCombobox,
} from "@/components/issuers/async-combobox";
import {
  buildProfileFormForCnae,
  emptyProfileForm,
  IssuerServiceProfileDialog,
  profileFormToInput,
  type ProfileFormState,
} from "@/components/issuers/issuer-service-profile-dialog";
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
import { classifyCnaeServiceEligibility } from "@/lib/cnae-tax-intelligence";
import {
  formatCnaeCode,
  formatCnaeDescription,
  formatCnaeLine,
  stripCnaeCodePrefix,
} from "@/lib/format-cnae";
import { formatCep, formatCnpj, formatPhone } from "@/lib/format-document";
import { formatProxyDocumentDisplay } from "@/lib/certificate-cnpj";
import {
  decodeProxyTargetValue,
  encodeProxyTargetValue,
  type IssuerCertificateMode,
  type ProxyTargetOption,
} from "@/lib/issuer-proxy";
import {
  deriveDefaultIbsCbsRegime,
  deriveDefaultPisCofinsRegime,
  deriveOpSimpNacFromTaxRegime,
  deriveTaxRegimeFromOpSimpNac,
  IBS_CBS_REGIME_OPTIONS,
  ISSUER_TAX_REGIME_OPTIONS,
  REG_AP_TRIB_SN_OPTIONS,
  REG_ESP_TRIB_OPTIONS,
  type IssuerIbsCbsRegime,
  type IssuerPisCofinsRegime,
  type IssuerTaxRegime,
} from "@/lib/nfse-tributacao-options";
import { isValidCnpj } from "@/lib/validate-document";
import type { IssuerFormState } from "@/schemas/issuers";

const AddressMap = dynamic(
  () => import("@/components/clients/address-map").then((m) => m.AddressMap),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-lg bg-muted" /> },
);

type IssuerFields = {
  legalName: string;
  tradeName: string;
  cnpj: string;
  municipalRegistration: string;
  stateRegistration: string;
  codMunicipioIbge: string;
  municipalityLabel: string;
  email: string;
  phone: string;
  opSimpNac: "1" | "2" | "3";
  taxRegime: IssuerTaxRegime;
  pisCofinsRegime: IssuerPisCofinsRegime;
  ibsCbsRegime: IssuerIbsCbsRegime;
  regApTribSn: "1" | "2" | "3" | "";
  regEspTrib: "0" | "1" | "2" | "3" | "4" | "5" | "6";
  incentivadorCultural: boolean;
  dpsSeries: string;
  nextDpsNumber: string;
  environment: "homologacao" | "producao";
  certificateMode: IssuerCertificateMode;
  proxyIssuerId: string;
  proxyCertificateId: string;
  proxyTargetValue: string;
  defaultBankAccountId: string;
  status: "active" | "inactive";
  isDefault: boolean;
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

type CnaeSelection = {
  code: string;
  label: string;
  isPrimary: boolean;
  isService: boolean;
  nonServiceReason?: string;
};

type IssuerFormProps = {
  mode: "create" | "edit";
  issuerId?: string;
  bankAccountOptions?: Array<{ id: string; label: string }>;
  proxyTargets?: ProxyTargetOption[];
  initialIssuer?: Partial<IssuerFields>;
  initialAddress?: Partial<AddressFields> & { latitude?: number; longitude?: number };
  initialCnaes?: Array<{ code: string; label: string; isPrimary: boolean }>;
  showSimplesFields?: boolean;
};

const defaultIssuer: IssuerFields = {
  legalName: "",
  tradeName: "",
  cnpj: "",
  municipalRegistration: "",
  stateRegistration: "",
  codMunicipioIbge: "",
  municipalityLabel: "",
  email: "",
  phone: "",
  opSimpNac: "1",
  taxRegime: "lucro_presumido",
  pisCofinsRegime: "cumulativo",
  ibsCbsRegime: "regular",
  regApTribSn: "",
  regEspTrib: "0",
  incentivadorCultural: false,
  dpsSeries: "1",
  nextDpsNumber: "1",
  environment: "homologacao",
  certificateMode: "own_a1",
  proxyIssuerId: "",
  proxyCertificateId: "",
  proxyTargetValue: "",
  defaultBankAccountId: "",
  status: "active",
  isDefault: false,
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

const OP_SIMP_NAC_LABELS: Record<"1" | "2" | "3", string> = {
  "1": "Regime Normal",
  "2": "MEI",
  "3": "Simples Nacional (ME/EPP)",
};

function draftProfileFromPublicCnae(item: PublicCnpjCnae): ProfileFormState {
  const s = item.taxSuggestion;
  const cleanName = formatCnaeDescription(stripCnaeCodePrefix(item.code, item.description));
  const cnaeLabel = formatCnaeLine(item.code, cleanName);

  return {
    ...emptyProfileForm,
    name: cleanName.slice(0, 120),
    cnaeCode: item.code,
    cnaeLabel,
    nationalServiceCode: s.nationalServiceCode,
    nationalServiceLabel:
      s.nationalServiceCode && s.nationalServiceDescription
        ? `${s.nationalServiceCode} — ${s.nationalServiceDescription}`
        : s.nationalServiceCode,
    nbsCode: s.nbsCode,
    issRate: s.suggestedIssRate.toFixed(2),
    pTotTribSn: s.suggestedPTotTribSn !== undefined ? s.suggestedPTotTribSn.toFixed(2) : "",
    pTotTribFed: s.suggestedPTotTribFed !== undefined ? s.suggestedPTotTribFed.toFixed(2) : "",
    pTotTribEst: s.suggestedPTotTribFed !== undefined ? "0.00" : "",
    pTotTribMun: "",
    irrfRate: s.suggestedIrrfRate !== undefined ? s.suggestedIrrfRate.toFixed(2) : "",
    inssRate: s.suggestedInssRate !== undefined ? s.suggestedInssRate.toFixed(2) : "",
    ibsCbsCst: s.suggestedIbsCbsCst,
    issqnCst: s.suggestedIbsCbsCst,
    cClassTrib: s.suggestedCClassTrib,
    isDefault: item.isPrimary,
    suggestionHint: [s.simplesAnexoExplanation, s.suggestedIbsCbsHint].filter(Boolean).join(" · ") || undefined,
  };
}

export function IssuerForm({
  mode,
  issuerId,
  bankAccountOptions = [],
  proxyTargets = [],
  initialIssuer,
  initialAddress,
  initialCnaes = [],
}: IssuerFormProps) {
  const isCreateMode = mode === "create";
  const initialTaxRegime =
    initialIssuer?.taxRegime ?? deriveTaxRegimeFromOpSimpNac(initialIssuer?.opSimpNac ?? "1");
  const initialProxyTargetValue =
    initialIssuer?.proxyTargetValue ||
    (initialIssuer?.proxyIssuerId
      ? encodeProxyTargetValue("issuer", initialIssuer.proxyIssuerId)
      : initialIssuer?.proxyCertificateId
        ? encodeProxyTargetValue("certificate", initialIssuer.proxyCertificateId)
        : "");
  const [issuer, setIssuer] = useState<IssuerFields>({
    ...defaultIssuer,
    ...initialIssuer,
    proxyTargetValue: initialProxyTargetValue,
    taxRegime: initialTaxRegime,
    opSimpNac: deriveOpSimpNacFromTaxRegime(initialTaxRegime),
    pisCofinsRegime:
      initialIssuer?.pisCofinsRegime ?? deriveDefaultPisCofinsRegime(initialTaxRegime),
    ibsCbsRegime: initialIssuer?.ibsCbsRegime ?? deriveDefaultIbsCbsRegime(initialTaxRegime),
    cnpj: initialIssuer?.cnpj ? formatCnpj(initialIssuer.cnpj) : "",
    phone: initialIssuer?.phone ? formatPhone(initialIssuer.phone) : "",
  });
  const [address, setAddress] = useState<AddressFields>({
    ...defaultAddress,
    ...initialAddress,
    postalCode: initialAddress?.postalCode ? formatCep(initialAddress.postalCode) : "",
  });
  const [cnaes, setCnaes] = useState<CnaeSelection[]>(() =>
    initialCnaes.map((item) => {
      const eligibility = classifyCnaeServiceEligibility(item.code, item.label);
      return {
        ...item,
        isService: eligibility.isService,
        nonServiceReason: eligibility.reason,
      };
    }),
  );
  const [draftProfiles, setDraftProfiles] = useState<Record<string, ProfileFormState>>({});
  const [selectedProfileCodes, setSelectedProfileCodes] = useState<Record<string, boolean>>({});
  const [showNonServiceCnaes, setShowNonServiceCnaes] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const [editingCnae, setEditingCnae] = useState<CnaeSelection | null>(null);
  const [profileDialogForm, setProfileDialogForm] = useState<ProfileFormState | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(() =>
    typeof initialAddress?.latitude === "number" &&
    typeof initialAddress?.longitude === "number"
      ? { lat: initialAddress.latitude, lng: initialAddress.longitude }
      : null,
  );
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [formState, setFormState] = useState<IssuerFormState>({});
  const [cnaeComboboxKey, setCnaeComboboxKey] = useState(0);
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
          const cityLabel = cep.localidade && cep.uf ? `${cep.localidade}/${cep.uf}` : "";
          setAddress((cur) => ({
            ...cur,
            street: cur.street || cep.logradouro || "",
            neighborhood: cur.neighborhood || cep.bairro || "",
            city: cur.city || cep.localidade || "",
            state: cur.state || cep.uf || "",
            codMunicipioIbge: cur.codMunicipioIbge || ibgeDigits,
          }));
          if (ibgeDigits.length === 7) {
            setIssuer((cur) =>
              cur.codMunicipioIbge
                ? cur
                : {
                    ...cur,
                    codMunicipioIbge: ibgeDigits,
                    municipalityLabel: cur.municipalityLabel || cityLabel,
                  },
            );
          }
        },
      )
      .catch(() => undefined);

    return () => controller.abort();
  }, [address.postalCode]);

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
      const result = await lookupCnpjAction(digits);

      if (!result.success) {
        setCnpjLookupFeedback({ tone: "error", text: result.message });
        return;
      }

      const data = result.data;

      const lookedUpTaxRegime = deriveTaxRegimeFromOpSimpNac(data.opSimpNac);
      const shouldSuggestProxy =
        isCreateMode && data.opSimpNac === "2" && proxyTargets.length > 0;

      setIssuer((prev) => ({
        ...prev,
        cnpj: formatCnpj(data.cnpj),
        legalName: data.legalName || prev.legalName,
        tradeName: data.tradeName || prev.tradeName,
        email: data.email || prev.email,
        phone: data.phone ? formatPhone(data.phone) : prev.phone,
        codMunicipioIbge: data.codMunicipioIbge || prev.codMunicipioIbge,
        municipalityLabel: data.municipalityLabel || prev.municipalityLabel,
        opSimpNac: data.opSimpNac,
        taxRegime:
          data.opSimpNac === "1" && prev.taxRegime === "lucro_real"
            ? "lucro_real"
            : lookedUpTaxRegime,
        pisCofinsRegime: deriveDefaultPisCofinsRegime(
          data.opSimpNac === "1" && prev.taxRegime === "lucro_real"
            ? "lucro_real"
            : lookedUpTaxRegime,
        ),
        ibsCbsRegime:
          data.opSimpNac === "3" && prev.ibsCbsRegime === "simples_outside"
            ? "simples_outside"
            : deriveDefaultIbsCbsRegime(lookedUpTaxRegime),
        regApTribSn: data.opSimpNac === "3" ? prev.regApTribSn || "1" : "",
        certificateMode: shouldSuggestProxy ? "delegated_issuer" : prev.certificateMode,
        proxyTargetValue: shouldSuggestProxy
          ? prev.proxyTargetValue || proxyTargets[0]!.value
          : prev.proxyTargetValue,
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

      if (data.codMunicipioIbge) {
        setEditingMunicipality(false);
      }

      let serviceReadyCount = 0;

      if (isCreateMode && data.cnaes.length > 0) {
        const nextCnaes: CnaeSelection[] = data.cnaes.map((item) => ({
          code: item.code,
          label: formatCnaeDescription(stripCnaeCodePrefix(item.code, item.description)),
          isPrimary: item.isPrimary,
          isService: item.taxSuggestion.isService,
          nonServiceReason: item.taxSuggestion.nonServiceReason,
        }));

        const nextDrafts: Record<string, ProfileFormState> = {};
        const nextSelected: Record<string, boolean> = {};
        let assignedDefault = false;

        for (const item of data.cnaes) {
          if (!item.taxSuggestion.isService) continue;
          const draft = draftProfileFromPublicCnae(item);
          if (!assignedDefault && (item.isPrimary || Boolean(draft.nationalServiceCode))) {
            draft.isDefault = true;
            assignedDefault = true;
          } else {
            draft.isDefault = false;
          }
          nextDrafts[item.code] = draft;
          if (draft.nationalServiceCode) {
            nextSelected[item.code] = true;
            serviceReadyCount += 1;
          }
        }

        setCnaes(nextCnaes);
        setDraftProfiles(nextDrafts);
        setSelectedProfileCodes(nextSelected);
      }

      const regimeLabel = OP_SIMP_NAC_LABELS[data.opSimpNac];
      const municipalityPart = data.municipalityLabel ? ` · ${data.municipalityLabel}` : "";
      const cnaeSummary =
        isCreateMode && data.cnaes.length > 0
          ? ` ${data.cnaes.length} CNAE(s) importado(s) e ${serviceReadyCount} tributação(ões) de serviço pré-calculada(s).`
          : "";

      setCnpjLookupFeedback({
        tone: "success",
        text: `Dados carregados da Receita Federal — ${data.legalName} (${data.statusText} · ${regimeLabel}${municipalityPart}).${cnaeSummary}`,
      });
    });
  }

  function handleCnpjChange(rawValue: string) {
    const formatted = formatCnpj(rawValue);
    updateIssuerField("cnpj", formatted);

    if (isCreateMode) {
      const digits = rawValue.replace(/\D/g, "");
      if (digits.length === 14 && isValidCnpj(digits) && digits !== lastAutoLookupCnpjRef.current) {
        runCnpjLookup(digits);
      }
    }
  }

  function updateIssuerField<K extends keyof IssuerFields>(key: K, value: IssuerFields[K]) {
    setIssuer((prev) => ({ ...prev, [key]: value }));
  }

  function handleTaxRegimeChange(nextRegime: IssuerTaxRegime) {
    const nextOp = deriveOpSimpNacFromTaxRegime(nextRegime);
    setIssuer((prev) => ({
      ...prev,
      taxRegime: nextRegime,
      opSimpNac: nextOp,
      pisCofinsRegime: deriveDefaultPisCofinsRegime(nextRegime),
      ibsCbsRegime:
        nextRegime === "simples_nacional" && prev.ibsCbsRegime === "simples_outside"
          ? "simples_outside"
          : deriveDefaultIbsCbsRegime(nextRegime),
      regApTribSn: nextOp === "3" ? prev.regApTribSn || "1" : "",
    }));

    if (isCreateMode) {
      setDraftProfiles((prev) => {
        const updated: Record<string, ProfileFormState> = {};
        for (const [code, profile] of Object.entries(prev)) {
          updated[code] = {
            ...profile,
            pTotTribSn:
              nextOp === "3"
                ? profile.pTotTribSn || "6.00"
                : nextOp === "1"
                  ? ""
                  : profile.pTotTribSn,
            pTotTribFed: nextOp === "1" ? profile.pTotTribFed || "13.45" : "",
            pTotTribEst: nextOp === "1" ? profile.pTotTribEst || "0.00" : "",
            issRate: nextOp === "2" ? "0.00" : profile.issRate === "0.00" ? "2.00" : profile.issRate,
          };
        }
        return updated;
      });
    }
  }

  function updateAddressField<K extends keyof AddressFields>(key: K, value: AddressFields[K]) {
    setAddress((prev) => ({ ...prev, [key]: value }));
  }

  function addCnae(option: { value: string; label: string; description?: string }) {
    const description = formatCnaeDescription(
      stripCnaeCodePrefix(option.value, option.description ?? option.label),
    );
    const eligibility = classifyCnaeServiceEligibility(option.value, description);

    setCnaes((prev) => {
      if (prev.some((item) => item.code === option.value)) {
        return prev;
      }

      return [
        ...prev,
        {
          code: option.value,
          label: description,
          isPrimary: prev.length === 0,
          isService: eligibility.isService,
          nonServiceReason: eligibility.reason,
        },
      ];
    });
    setCnaeComboboxKey((current) => current + 1);

    if (isCreateMode) {
      void buildProfileFormForCnae(
        { code: option.value, label: description, isPrimary: cnaes.length === 0 },
        issuer.opSimpNac,
      ).then((suggested) => {
        setDraftProfiles((prev) => ({ ...prev, [option.value]: suggested }));
        if (eligibility.isService && suggested.nationalServiceCode) {
          setSelectedProfileCodes((prev) => ({ ...prev, [option.value]: true }));
        }
      });
    }
  }

  function setPrimaryCnae(code: string) {
    setCnaes((prev) => prev.map((item) => ({ ...item, isPrimary: item.code === code })));
  }

  function removeCnae(code: string) {
    setCnaes((prev) => {
      const next = prev.filter((item) => item.code !== code);
      if (next.length > 0 && !next.some((item) => item.isPrimary)) {
        next[0]!.isPrimary = true;
      }
      return next;
    });
    setDraftProfiles((prev) => {
      const next = { ...prev };
      delete next[code];
      return next;
    });
    setSelectedProfileCodes((prev) => {
      const next = { ...prev };
      delete next[code];
      return next;
    });
  }

  async function openCnaeTributacao(cnae: CnaeSelection) {
    setEditingCnae(cnae);

    const draftProfile = draftProfiles[cnae.code];
    if (draftProfile) {
      setProfileDialogForm(draftProfile);
      setProfileDialogOpen(true);
      return;
    }

    const initialForm = await buildProfileFormForCnae(cnae, issuer.opSimpNac);
    setProfileDialogForm(initialForm);
    setProfileDialogOpen(true);
  }

  function handleGeocode() {
    startGeocode(async () => {
      setGeocodeError(null);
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
    });
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const resolvedIbge =
        issuer.codMunicipioIbge.replace(/\D/g, "") || address.codMunicipioIbge.replace(/\D/g, "");

      const decodedProxyTarget =
        issuer.certificateMode === "delegated_issuer"
          ? decodeProxyTargetValue(issuer.proxyTargetValue || proxyTargets[0]?.value)
          : null;

      const issuerFields = {
        legalName: issuer.legalName,
        tradeName: issuer.tradeName,
        cnpj: issuer.cnpj.replace(/\D/g, ""),
        municipalRegistration: issuer.municipalRegistration,
        stateRegistration: issuer.stateRegistration,
        codMunicipioIbge: resolvedIbge,
        email: issuer.email,
        phone: issuer.phone,
        opSimpNac: issuer.opSimpNac,
        taxRegime: issuer.taxRegime,
        pisCofinsRegime: issuer.pisCofinsRegime,
        ibsCbsRegime: issuer.ibsCbsRegime,
        regApTribSn: issuer.regApTribSn,
        regEspTrib: issuer.regEspTrib,
        incentivadorCultural: issuer.incentivadorCultural,
        dpsSeries: issuer.dpsSeries,
        nextDpsNumber: issuer.nextDpsNumber.trim() === "" ? 1 : issuer.nextDpsNumber,
        environment: issuer.environment,
        certificateMode: issuer.certificateMode,
        proxyIssuerId:
          decodedProxyTarget?.kind === "issuer"
            ? decodedProxyTarget.id
            : issuer.certificateMode === "delegated_issuer"
              ? issuer.proxyIssuerId || null
              : null,
        proxyCertificateId:
          decodedProxyTarget?.kind === "certificate"
            ? decodedProxyTarget.id
            : issuer.certificateMode === "delegated_issuer" && !decodedProxyTarget
              ? issuer.proxyCertificateId || null
              : null,
        defaultBankAccountId: issuer.defaultBankAccountId || null,
        status: issuer.status,
        isDefault: issuer.isDefault,
      };

      const selectedProfiles = isCreateMode
        ? Object.entries(draftProfiles)
            .filter(
              ([code, profile]) =>
                selectedProfileCodes[code] && Boolean(profile.nationalServiceCode),
            )
            .map(([, profile]) => profileFormToInput(profile))
        : [];

      const payload = {
        issuer: {
          ...issuerFields,
          ...(isCreateMode
            ? {
                cnaes: cnaes.map((item) => ({ code: item.code, isPrimary: item.isPrimary })),
              }
            : {}),
        },
        address: {
          ...address,
          postalCode: address.postalCode.replace(/\D/g, ""),
          codMunicipioIbge: address.codMunicipioIbge.replace(/\D/g, "") || resolvedIbge,
          latitude: coords?.lat,
          longitude: coords?.lng,
          ownerType: "issuer" as const,
          type: "main" as const,
        },
        ...(isCreateMode ? { serviceProfiles: selectedProfiles } : {}),
      };

      if (isCreateMode) {
        const result = await createIssuerWithAddressAction(payload);
        if (result) setFormState(result);
      } else if (issuerId) {
        const result = await updateIssuerWithAddressAction(issuerId, payload);
        if (result) {
          setFormState(result);
          if (result.success && result.coordinates) {
            const next = { lat: result.coordinates.latitude, lng: result.coordinates.longitude };
            setCoords(next);
            setFlyTarget(next);
          }
        }
      }
    });
  }

  const issuerErrors = formState.errors?.issuer;
  const addressErrors = formState.errors?.address;
  const validationMessages = [
    ...(formState.errors?.form ?? []),
    ...Object.values(issuerErrors ?? {}).flatMap((messages) => messages ?? []),
    ...Object.values(addressErrors ?? {}).flatMap((messages) => messages ?? []),
  ];

  const serviceCnaes = cnaes.filter((item) => item.isService);
  const nonServiceCnaes = cnaes.filter((item) => !item.isService);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {validationMessages.length > 0 ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {validationMessages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Dados do emissor</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          {/* CNPJ primeiro com preenchimento automático pelo cartão CNPJ */}
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="cnpj">CNPJ</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="cnpj"
                value={issuer.cnpj}
                onChange={(e) => handleCnpjChange(e.target.value)}
                placeholder="00.000.000/0000-00"
                className="sm:max-w-xs"
                required
              />
              <Button
                type="button"
                variant="outline"
                disabled={lookingUpCnpj || issuer.cnpj.replace(/\D/g, "").length !== 14}
                onClick={() => runCnpjLookup(issuer.cnpj)}
              >
                {lookingUpCnpj ? (
                  <>
                    <Loader2Icon className="size-4 animate-spin" />
                    Consultando Receita…
                  </>
                ) : (
                  <>
                    <SearchIcon className="size-4" />
                    {isCreateMode ? "Buscar dados do CNPJ" : "Atualizar pelo CNPJ"}
                  </>
                )}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {isCreateMode
                ? "Digite o CNPJ para preencher razão social, município emissor (IBGE), endereço, Simples Nacional e CNAEs automaticamente."
                : "Use o botão para sincronizar dados cadastrais públicos da Receita Federal."}
            </p>
            {cnpjLookupFeedback ? (
              <div
                className={
                  cnpjLookupFeedback.tone === "success"
                    ? "flex items-start gap-2 rounded-md border border-success/30 bg-success-soft px-3 py-2 text-xs text-success"
                    : "rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                }
              >
                {cnpjLookupFeedback.tone === "success" ? (
                  <CheckCircle2Icon className="mt-0.5 size-3.5 shrink-0" />
                ) : null}
                <span>{cnpjLookupFeedback.text}</span>
              </div>
            ) : null}
            {issuerErrors?.cnpj?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="legalName">Razão social</Label>
            <Input
              id="legalName"
              value={issuer.legalName}
              onChange={(e) => updateIssuerField("legalName", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="tradeName">Nome fantasia</Label>
            <Input
              id="tradeName"
              value={issuer.tradeName}
              onChange={(e) => updateIssuerField("tradeName", e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="municipalRegistration">Inscrição municipal</Label>
            <Input
              id="municipalRegistration"
              value={issuer.municipalRegistration}
              onChange={(e) => updateIssuerField("municipalRegistration", e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="stateRegistration">Inscrição estadual (IE)</Label>
            <Input
              id="stateRegistration"
              value={issuer.stateRegistration}
              onChange={(e) => updateIssuerField("stateRegistration", e.target.value)}
              placeholder="Somente números"
              maxLength={20}
            />
            <p className="text-xs text-muted-foreground">
              Necessária para habilitar e emitir NF-e de mercadorias (Modelo 55).
            </p>
            {issuerErrors?.stateRegistration?.map((err) => (
              <p key={err} className="text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              value={issuer.email}
              onChange={(e) => updateIssuerField("email", e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Telefone</Label>
            <Input
              id="phone"
              value={issuer.phone}
              onChange={(e) => updateIssuerField("phone", formatPhone(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="taxRegime">Regime tributário</Label>
            <Select
              value={issuer.taxRegime}
              onValueChange={(value) => handleTaxRegimeChange(value as IssuerTaxRegime)}
            >
              <SelectTrigger id="taxRegime">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ISSUER_TAX_REGIME_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {ISSUER_TAX_REGIME_OPTIONS.find((option) => option.value === issuer.taxRegime)
                ?.description ?? ""}
            </p>
          </div>
          {issuer.opSimpNac === "3" ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="regApTribSn">Apuração do Simples Nacional</Label>
                <Select
                  value={issuer.regApTribSn || ""}
                  onValueChange={(value) =>
                    updateIssuerField("regApTribSn", value as IssuerFields["regApTribSn"])
                  }
                >
                  <SelectTrigger id="regApTribSn">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {REG_AP_TRIB_SN_OPTIONS.filter((option) => option.value !== "").map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {issuerErrors?.regApTribSn?.map((err) => (
                  <p key={err} className="text-sm text-destructive">
                    {err}
                  </p>
                ))}
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="ibsCbsRegime">Apuração IBS / CBS (Reforma Tributária)</Label>
                <Select
                  value={issuer.ibsCbsRegime}
                  onValueChange={(value) =>
                    updateIssuerField("ibsCbsRegime", value as IssuerIbsCbsRegime)
                  }
                >
                  <SelectTrigger id="ibsCbsRegime">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {IBS_CBS_REGIME_OPTIONS.filter(
                      (option) =>
                        option.value === "simples_inside" || option.value === "simples_outside",
                    ).map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {IBS_CBS_REGIME_OPTIONS.find((option) => option.value === issuer.ibsCbsRegime)
                    ?.description ?? ""}
                </p>
              </div>
            </>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="regEspTrib">Regime especial de tributação</Label>
            <Select
              value={issuer.regEspTrib}
              onValueChange={(value) =>
                updateIssuerField("regEspTrib", value as IssuerFields["regEspTrib"])
              }
            >
              <SelectTrigger id="regEspTrib">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REG_ESP_TRIB_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="environment">Ambiente NFS-e</Label>
            <Select
              value={issuer.environment}
              onValueChange={(value) =>
                updateIssuerField("environment", value as IssuerFields["environment"])
              }
            >
              <SelectTrigger id="environment">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="homologacao">Homologação</SelectItem>
                <SelectItem value="producao">Produção</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dpsSeries">Série DPS</Label>
            <Input
              id="dpsSeries"
              value={issuer.dpsSeries}
              onChange={(e) => updateIssuerField("dpsSeries", e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nextDpsNumber">Próximo número RPS</Label>
            <Input
              id="nextDpsNumber"
              type="number"
              min={1}
              step={1}
              value={issuer.nextDpsNumber}
              onChange={(e) => updateIssuerField("nextDpsNumber", e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Deve coincidir com o próximo número na prefeitura (última NFS-e + 1).
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <Select
              value={issuer.status}
              onValueChange={(value) => updateIssuerField("status", value as IssuerFields["status"])}
            >
              <SelectTrigger id="status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Ativo</SelectItem>
                <SelectItem value="inactive">Inativo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="defaultBankAccountId">Conta bancária padrão</Label>
            <Select
              value={issuer.defaultBankAccountId || "none"}
              onValueChange={(value) =>
                updateIssuerField("defaultBankAccountId", value === "none" ? "" : value)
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
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input
              type="checkbox"
              checked={issuer.isDefault}
              onChange={(event) => updateIssuerField("isDefault", event.target.checked)}
            />
            Emissor padrão da empresa
          </label>
        </CardContent>
      </Card>

      {isCreateMode ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SparklesIcon className="size-4 text-primary" />
              Serviços e tributações (calculados pelos CNAEs)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Ao consultar o CNPJ, importamos os CNAEs e já calculamos o enquadramento fiscal dos
              serviços automaticamente. Marque os serviços que deseja emitir e clique em{" "}
              <strong>Ajustar</strong> se quiser alterar alguma alíquota.
            </p>

            <CnaeCombobox
              key={cnaeComboboxKey}
              label="Adicionar outro CNAE manualmente"
              value=""
              onSelect={addCnae}
              error={issuerErrors?.cnaes?.[0]}
            />

            {serviceCnaes.length > 0 ? (
              <div className="space-y-2.5">
                {serviceCnaes.map((item) => {
                  const draft = draftProfiles[item.code];
                  const isReady = Boolean(draft?.nationalServiceCode);
                  const isSelected = Boolean(selectedProfileCodes[item.code]);

                  return (
                    <div
                      key={item.code}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3.5"
                    >
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={isSelected}
                          disabled={!isReady}
                          onChange={(e) =>
                            setSelectedProfileCodes((prev) => ({
                              ...prev,
                              [item.code]: e.target.checked,
                            }))
                          }
                          aria-label={`Criar tributação automática para ${item.label}`}
                        />
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-foreground">
                              {item.label}
                            </span>
                            <span className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-secondary-foreground">
                              {formatCnaeCode(item.code)}
                            </span>
                            {item.isPrimary ? (
                              <span className="rounded bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-foreground">
                                Principal
                              </span>
                            ) : null}
                          </div>

                          {isReady && draft ? (
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-success">
                              <CheckCircle2Icon className="size-3.5 shrink-0" />
                              <span>
                                Pronto · LC 116 {draft.nationalServiceCode} · ISS{" "}
                                {Number(draft.issRate).toFixed(2)}%
                                {draft.pTotTribSn ? ` · Simples ${Number(draft.pTotTribSn).toFixed(2)}%` : ""}
                              </span>
                            </p>
                          ) : (
                            <p className="text-xs text-warning">
                              Clique em Ajustar para escolher o código de serviço (LC 116).
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!item.isPrimary ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => setPrimaryCnae(item.code)}
                          >
                            Principal
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => void openCnaeTributacao(item)}
                        >
                          <PencilIcon className="size-3" />
                          Ajustar
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-muted-foreground"
                          onClick={() => removeCnae(item.code)}
                        >
                          Remover
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : cnaes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Informe o CNPJ acima para carregar os CNAEs automaticamente ou adicione manualmente.
              </p>
            ) : null}

            {nonServiceCnaes.length > 0 ? (
              <div className="rounded-lg border border-dashed bg-muted/30 px-4 py-3">
                <button
                  type="button"
                  className="flex w-full items-center justify-between text-left text-xs font-medium text-muted-foreground hover:text-foreground"
                  onClick={() => setShowNonServiceCnaes((prev) => !prev)}
                >
                  <span>
                    {nonServiceCnaes.length}{" "}
                    {nonServiceCnaes.length === 1
                      ? "atividade de comércio/alimentação (não precisa de tributação NFS-e)"
                      : "atividades de comércio/alimentação (não precisam de tributação NFS-e)"}
                  </span>
                  {showNonServiceCnaes ? (
                    <ChevronUpIcon className="size-4" />
                  ) : (
                    <ChevronDownIcon className="size-4" />
                  )}
                </button>

                {showNonServiceCnaes ? (
                  <ul className="mt-3 space-y-2 border-t pt-3 text-xs">
                    {nonServiceCnaes.map((item) => (
                      <li
                        key={item.code}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-medium text-foreground">
                            {formatCnaeCode(item.code)} — {item.label}
                          </span>
                          {item.nonServiceReason ? (
                            <p className="text-muted-foreground">{item.nonServiceReason}</p>
                          ) : null}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-muted-foreground"
                          onClick={() => removeCnae(item.code)}
                        >
                          Remover
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Endereço</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="postalCode">CEP</Label>
            <Input
              id="postalCode"
              value={address.postalCode}
              onChange={(e) => updateAddressField("postalCode", formatCep(e.target.value))}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="street">Logradouro</Label>
            <Input
              id="street"
              value={address.street}
              onChange={(e) => updateAddressField("street", e.target.value)}
              required
            />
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
          </div>
          <div className="space-y-2">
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

          <div className="md:col-span-2">
            {editingMunicipality || Boolean(issuerErrors?.codMunicipioIbge?.length) ? (
              <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                <AsyncCombobox
                  label="Município emissor (IBGE)"
                  placeholder="Busque por cidade ou código IBGE"
                  value={issuer.codMunicipioIbge}
                  displayValue={issuer.municipalityLabel}
                  searchAction={searchMunicipalitiesCombobox}
                  onSelect={(option) => {
                    updateIssuerField("codMunicipioIbge", option.value);
                    updateIssuerField("municipalityLabel", option.label);
                    setAddress((cur) => ({
                      ...cur,
                      codMunicipioIbge: cur.codMunicipioIbge || option.value,
                    }));
                    setEditingMunicipality(false);
                  }}
                  error={issuerErrors?.codMunicipioIbge?.[0]}
                />
                {issuer.codMunicipioIbge && !issuerErrors?.codMunicipioIbge?.length ? (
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
            ) : issuer.codMunicipioIbge ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 text-foreground">
                  <MapPinIcon className="size-3.5 shrink-0 text-primary" />
                  <span className="text-muted-foreground">Município emissor (NFS-e):</span>
                  <span className="font-medium">
                    {issuer.municipalityLabel || issuer.codMunicipioIbge}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    · IBGE {issuer.codMunicipioIbge}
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
                    Município emissor (IBGE) preenchido automaticamente pelo CNPJ ou CEP.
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
          </div>

          <div className="md:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={handleGeocode} disabled={geocoding}>
                {geocoding ? "Localizando..." : "Localizar no mapa"}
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
            {geocodeError ? <p className="mt-2 text-sm text-destructive">{geocodeError}</p> : null}
            {addressErrors?.codMunicipioIbge?.map((err) => (
              <p key={err} className="mt-2 text-sm text-destructive">
                {err}
              </p>
            ))}
          </div>
          <div className="md:col-span-2">
            <AddressMap
              latitude={coords?.lat ?? null}
              longitude={coords?.lng ?? null}
              flyTarget={flyTarget}
              onMapClick={(nextCoords) => {
                setCoords(nextCoords);
                setFlyTarget(null);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {isCreateMode ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Assinatura digital da NFS-e</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => updateIssuerField("certificateMode", "own_a1")}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  issuer.certificateMode === "own_a1"
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "hover:bg-muted/40"
                }`}
              >
                <p className="text-sm font-semibold">Certificado digital A1 próprio</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Você fará o upload do arquivo .pfx/.p12 deste CNPJ após criar o emissor.
                </p>
              </button>

              <button
                type="button"
                disabled={proxyTargets.length === 0}
                onClick={() => {
                  updateIssuerField("certificateMode", "delegated_issuer");
                  if (!issuer.proxyTargetValue && proxyTargets[0]) {
                    updateIssuerField("proxyTargetValue", proxyTargets[0].value);
                  }
                }}
                className={`rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  issuer.certificateMode === "delegated_issuer"
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "hover:bg-muted/40"
                }`}
              >
                <p className="text-sm font-semibold">
                  Procuração Eletrônica RFB (sem certificado)
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {proxyTargets.length > 0
                    ? "Usa o certificado A1 de outro emissor da empresa ou de um procurador cadastrado (e-CPF / e-CNPJ) com procuração 00233."
                    : "Cadastre primeiro o certificado A1 em um emissor principal ou em Procuradores (e-CPF / e-CNPJ) para habilitar."}
                </p>
              </button>
            </div>

            {issuer.certificateMode === "delegated_issuer" && proxyTargets.length > 0 ? (
              <div className="space-y-2">
                <Label htmlFor="proxyTargetValue">Procurador (dono do certificado A1)</Label>
                <Select
                  value={issuer.proxyTargetValue || proxyTargets[0]!.value}
                  onValueChange={(value) => updateIssuerField("proxyTargetValue", value)}
                >
                  <SelectTrigger id="proxyTargetValue" className="md:max-w-lg">
                    <SelectValue placeholder="Selecione o procurador" />
                  </SelectTrigger>
                  <SelectContent>
                    {proxyTargets.map((proxy) => (
                      <SelectItem key={proxy.value} value={proxy.value}>
                        {proxy.label} ({proxy.holderType === "cpf" ? "e-CPF" : "e-CNPJ"}) ·{" "}
                        {formatProxyDocumentDisplay(proxy.holderType, proxy.document)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Após criar o emissor, você verá o passo a passo e o botão para copiar as
                  instruções de procuração (serviço 00233) para o cliente/profissional.
                </p>
                {issuerErrors?.proxyIssuerId?.map((err) => (
                  <p key={err} className="text-sm text-destructive">
                    {err}
                  </p>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {formState.errors?.form?.map((err) => (
        <p key={err} className="text-sm text-destructive">
          {err}
        </p>
      ))}

      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Salvando..." : mode === "create" ? "Criar emissor" : "Salvar alterações"}
        </Button>
      </div>

      {isCreateMode ? (
        <IssuerServiceProfileDialog
          open={profileDialogOpen}
          onOpenChange={setProfileDialogOpen}
          initialForm={profileDialogForm}
          lockCnae={Boolean(editingCnae)}
          opSimpNac={issuer.opSimpNac}
          showSimplesFields={issuer.opSimpNac !== "1"}
          requirePTotTribSn={issuer.opSimpNac === "3"}
          onDraftSave={(form) => {
            if (!editingCnae) {
              return;
            }
            setDraftProfiles((prev) => ({
              ...prev,
              [editingCnae.code]: form,
            }));
            if (form.nationalServiceCode) {
              setSelectedProfileCodes((prev) => ({
                ...prev,
                [editingCnae.code]: true,
              }));
            }
          }}
        />
      ) : null}
    </form>
  );
}
