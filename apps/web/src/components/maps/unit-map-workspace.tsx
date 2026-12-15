"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangleIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CrosshairIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  FileCheck2Icon,
  Loader2Icon,
  MapPinIcon,
  Maximize2Icon,
  MessageCircleIcon,
  Minimize2Icon,
  NavigationIcon,
  PresentationIcon,
  RadarIcon,
  RefreshCwIcon,
  RocketIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  TargetIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { geocodeClientPrimaryAddressAction } from "@/actions/addresses";
import { geocodeCrmAccountLocationAction } from "@/actions/crm-locations";
import { geocodeMapQueryAction } from "@/actions/geocode";
import { FacilaSymbol } from "@/components/brand/facila-logo";
import {
  PIN_CATEGORY_ORDER,
  PIN_CATEGORY_STYLES,
  type MapBasemapStyleId,
} from "@/components/maps/pin-styles";
import type { MapFocusAnchor } from "@/components/maps/unit-map-canvas";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildGoogleMapsDirectionsUrl, buildWhatsappUrl } from "@/lib/crm-helpers";
import {
  classifyNpsScore,
  computeNearbyClients,
  formatClientTenureLabel,
  formatDistanceKm,
  formatRadiusLabel,
  PROXIMITY_RADIUS_OPTIONS_KM,
  type GeoCoordinates,
  type UnitMapPin,
  type UnitMapPinCategory,
} from "@/lib/geo-helpers";
import type { GeocodeCandidate } from "@/schemas/addresses";
import type { UnitMapData } from "@/server/maps/unit-map";

const UnitMapCanvas = dynamic(
  () => import("@/components/maps/unit-map-canvas").then((mod) => mod.UnitMapCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[580px] w-full items-center justify-center rounded-lg border bg-muted/30 text-sm text-muted-foreground">
        <Loader2Icon className="mr-2 size-4 animate-spin text-primary" aria-hidden="true" />
        Carregando mapa interativo...
      </div>
    ),
  },
);

type UnitMapWorkspaceProps = {
  data: UnitMapData;
  initialFocusId?: string | null;
  initialRadiusKm?: number;
  initialPresentation?: boolean;
};

type CustomFocusPoint = {
  label: string;
  latitude: number;
  longitude: number;
};

type SideTab = "details" | "list" | "pending";

function formatCityKey(pin: UnitMapPin): string | null {
  const c = pin.city?.trim();
  if (!c) return null;
  const s = pin.state?.trim().toUpperCase();
  return s ? `${c}/${s}` : c;
}

function matchesSearchText(pin: UnitMapPin, queryNormalized: string): boolean {
  if (!queryNormalized) return true;
  const haystack = [
    pin.name,
    pin.neighborhood,
    pin.city,
    pin.state,
    pin.segment,
    pin.openOpportunityTitle,
    pin.addressLabel,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(queryNormalized);
}

export function UnitMapWorkspace({
  data,
  initialFocusId = null,
  initialRadiusKm = 2,
  initialPresentation = false,
}: UnitMapWorkspaceProps) {
  const router = useRouter();
  const [geocodedOverrides, setGeocodedOverrides] = useState<
    Record<string, { latitude: number; longitude: number; geocodeStatus: string }>
  >({});

  const { pinsState, missingState } = useMemo(() => {
    const promoted: UnitMapPin[] = [];
    const remainingMissing: UnitMapPin[] = [];
    const existingPinIds = new Set(data.pins.map((p) => p.id));

    for (const item of data.missingCoords) {
      const override = geocodedOverrides[item.id];
      if (override && !existingPinIds.has(item.id)) {
        promoted.push({
          ...item,
          latitude: override.latitude,
          longitude: override.longitude,
          geocodeStatus: override.geocodeStatus,
          canAutoGeocode: false,
        });
      } else {
        remainingMissing.push(item);
      }
    }

    const mergedPins =
      promoted.length > 0
        ? [...data.pins, ...promoted].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
        : data.pins;

    return { pinsState: mergedPins, missingState: remainingMissing };
  }, [data.missingCoords, data.pins, geocodedOverrides]);

  const resolvedInitialPinId = useMemo(() => {
    if (!initialFocusId) return null;
    const exact = data.pins.find((p) => p.id === initialFocusId);
    if (exact) return exact.id;
    // Aceita também apenas UUID puro ou prefixo prospect: vindo de links do CRM
    if (initialFocusId.startsWith("prospect:")) {
      const accountId = initialFocusId.slice("prospect:".length);
      return data.pins.find((p) => p.accountId === accountId)?.id ?? null;
    }
    return (
      data.pins.find((p) => p.clientId === initialFocusId || p.accountId === initialFocusId)?.id ??
      null
    );
  }, [data.pins, initialFocusId]);

  const [searchQuery, setSearchQuery] = useState("");
  const [layerFilter, setLayerFilter] = useState<"all" | "client" | "lead">("all");
  const [categoryFilter, setCategoryFilter] = useState<UnitMapPinCategory | null>(null);
  const [onlyActiveContracts, setOnlyActiveContracts] = useState(false);
  const [onlyOpenOpportunities, setOnlyOpenOpportunities] = useState(false);
  const [onlyVisitsToday, setOnlyVisitsToday] = useState(false);
  const [includeInactiveClients, setIncludeInactiveClients] = useState(true);
  const [cityFilter, setCityFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");

  const [selectedPinId, setSelectedPinId] = useState<string | null>(resolvedInitialPinId);
  const [popupOpen, setPopupOpen] = useState<boolean>(Boolean(resolvedInitialPinId));
  const [customFocus, setCustomFocus] = useState<CustomFocusPoint | null>(null);
  const [proximityEnabled, setProximityEnabled] = useState<boolean>(
    Boolean(resolvedInitialPinId || initialPresentation),
  );
  const [radiusKm, setRadiusKm] = useState<number>(initialRadiusKm);
  const [pickLocationMode, setPickLocationMode] = useState(false);
  const [fitRequestKey, setFitRequestKey] = useState(0);

  const [presentationMode, setPresentationMode] = useState(initialPresentation);
  const [privacyMode, setPrivacyMode] = useState(false);
  const [hideOtherLeads, setHideOtherLeads] = useState(true);
  const [presentationCardOpen, setPresentationCardOpen] = useState(true);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [basemap, setBasemap] = useState<MapBasemapStyleId>(
    initialPresentation ? "light" : "streets",
  );
  const previousBasemapRef = useRef<MapBasemapStyleId>("streets");

  const [sideTab, setSideTab] = useState<SideTab>("details");

  // Simulador de endereço livre (HERE Geocoding)
  const [addressQuery, setAddressQuery] = useState("");
  const [addressCandidates, setAddressCandidates] = useState<GeocodeCandidate[]>([]);
  const [addressSearchError, setAddressSearchError] = useState<string | null>(null);
  const [searchingAddress, startAddressSearch] = useTransition();

  // Geocodificação rápida de registros pendentes
  const [geocodingPinId, setGeocodingPinId] = useState<string | null>(null);
  const [geocodeFeedback, setGeocodeFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  // Atalho ESC para sair do modo de marcação ou apresentação
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (pickLocationMode) {
        setPickLocationMode(false);
        return;
      }
      if (presentationMode) {
        setPresentationMode(false);
        setBasemap(previousBasemapRef.current);
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => undefined);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickLocationMode, presentationMode]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const openPresentationMode = useCallback(() => {
    previousBasemapRef.current = basemap;
    if (basemap === "streets") {
      setBasemap("light");
    }
    setPrivacyMode(true);
    setHideOtherLeads(true);
    setPresentationCardOpen(true);
    setPickLocationMode(false);
    setPresentationMode(true);
    if (selectedPinId || customFocus) {
      setProximityEnabled(true);
    }
  }, [basemap, customFocus, selectedPinId]);

  const closePresentationMode = useCallback(() => {
    setPresentationMode(false);
    setPickLocationMode(false);
    setBasemap(previousBasemapRef.current);
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    }
  }, []);

  const toggleBrowserFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  // Estatísticas globais da unidade
  const stats = useMemo(() => {
    let activeClientsPlotted = 0;
    let contractClientsPlotted = 0;
    let onboardingClientsPlotted = 0;
    let noContractClientsPlotted = 0;
    let pendingSignatureClientsPlotted = 0;
    let leadsPlotted = 0;
    let negotiationLeadsPlotted = 0;

    for (const pin of pinsState) {
      if (pin.layer === "client") {
        if (!pin.isInactiveClient) activeClientsPlotted += 1;
        if (pin.hasActiveContract) contractClientsPlotted += 1;
        else if (pin.hasPendingActivationContract) onboardingClientsPlotted += 1;
        else if (pin.hasPendingSignatureContract) pendingSignatureClientsPlotted += 1;
        else if (!pin.isInactiveClient) noContractClientsPlotted += 1;
      } else {
        leadsPlotted += 1;
        if (pin.hasOpenOpportunity) negotiationLeadsPlotted += 1;
      }
    }

    const totalRecords = pinsState.length + missingState.length;
    const coveragePercent =
      totalRecords > 0 ? Math.round((pinsState.length / totalRecords) * 100) : 0;

    return {
      activeClientsPlotted,
      contractClientsPlotted,
      onboardingClientsPlotted,
      noContractClientsPlotted,
      pendingSignatureClientsPlotted,
      hasUnitContracts: contractClientsPlotted > 0 || onboardingClientsPlotted > 0,
      presentationClientsPlotted:
        contractClientsPlotted > 0 || onboardingClientsPlotted > 0
          ? contractClientsPlotted + onboardingClientsPlotted
          : activeClientsPlotted,
      leadsPlotted,
      negotiationLeadsPlotted,
      totalPlotted: pinsState.length,
      totalMissing: missingState.length,
      coveragePercent,
      citiesCount: data.cities.length,
    };
  }, [data.cities.length, missingState.length, pinsState]);

  const queryNormalized = searchQuery.trim().toLowerCase();

  // Pinos filtrados no modo normal
  const filteredPins = useMemo(() => {
    return pinsState.filter((pin) => {
      if (layerFilter !== "all" && pin.layer !== layerFilter) return false;
      if (categoryFilter && pin.category !== categoryFilter) return false;
      if (
        !includeInactiveClients &&
        categoryFilter !== "client_inactive" &&
        pin.layer === "client" &&
        pin.isInactiveClient
      ) {
        return false;
      }
      if (onlyActiveContracts && !pin.hasActiveContract) return false;
      if (onlyOpenOpportunities && !pin.hasOpenOpportunity && pin.category !== "lead_negotiation") {
        return false;
      }
      if (onlyVisitsToday && !pin.hasVisitToday) return false;
      if (cityFilter !== "all" && formatCityKey(pin) !== cityFilter) return false;
      if (ownerFilter === "unassigned" && pin.ownerUserId !== null) return false;
      if (ownerFilter !== "all" && ownerFilter !== "unassigned" && pin.ownerUserId !== ownerFilter) {
        return false;
      }
      if (!matchesSearchText(pin, queryNormalized)) return false;
      return true;
    });
  }, [
    categoryFilter,
    cityFilter,
    includeInactiveClients,
    layerFilter,
    onlyActiveContracts,
    onlyOpenOpportunities,
    onlyVisitsToday,
    ownerFilter,
    pinsState,
    queryNormalized,
  ]);

  const filteredMissing = useMemo(() => {
    return missingState.filter((pin) => {
      if (layerFilter !== "all" && pin.layer !== layerFilter) return false;
      if (categoryFilter && pin.category !== categoryFilter) return false;
      if (
        !includeInactiveClients &&
        categoryFilter !== "client_inactive" &&
        pin.layer === "client" &&
        pin.isInactiveClient
      ) {
        return false;
      }
      if (onlyActiveContracts && !pin.hasActiveContract) return false;
      if (onlyOpenOpportunities && !pin.hasOpenOpportunity && pin.category !== "lead_negotiation") {
        return false;
      }
      if (onlyVisitsToday && !pin.hasVisitToday) return false;
      if (cityFilter !== "all" && formatCityKey(pin) !== cityFilter) return false;
      if (ownerFilter === "unassigned" && pin.ownerUserId !== null) return false;
      if (ownerFilter !== "all" && ownerFilter !== "unassigned" && pin.ownerUserId !== ownerFilter) {
        return false;
      }
      if (!matchesSearchText(pin, queryNormalized)) return false;
      return true;
    });
  }, [
    categoryFilter,
    cityFilter,
    includeInactiveClients,
    layerFilter,
    missingState,
    onlyActiveContracts,
    onlyOpenOpportunities,
    onlyVisitsToday,
    ownerFilter,
    queryNormalized,
  ]);

  const selectedPin = useMemo(
    () => (selectedPinId ? (pinsState.find((p) => p.id === selectedPinId) ?? null) : null),
    [pinsState, selectedPinId],
  );

  // Ponto focal ativo (Lead selecionado, Cliente selecionado ou Endereço simulado)
  const focusAnchor: MapFocusAnchor | null = useMemo(() => {
    if (customFocus) {
      return {
        id: null,
        label: customFocus.label,
        latitude: customFocus.latitude,
        longitude: customFocus.longitude,
        isCustomPoint: true,
        layer: "custom",
      };
    }
    if (selectedPin && selectedPin.latitude !== null && selectedPin.longitude !== null) {
      return {
        id: selectedPin.id,
        label:
          presentationMode && privacyMode && selectedPin.layer === "client"
            ? selectedPin.neighborhood
              ? `Cliente · ${selectedPin.neighborhood}`
              : "Cliente selecionado"
            : selectedPin.name,
        latitude: selectedPin.latitude,
        longitude: selectedPin.longitude,
        isCustomPoint: false,
        layer: selectedPin.layer,
      };
    }
    return null;
  }, [customFocus, presentationMode, privacyMode, selectedPin]);

  // Pinos efetivamente exibidos no canvas do mapa
  const mapVisiblePins = useMemo(() => {
    if (!presentationMode) return filteredPins;
    return pinsState.filter((pin) => {
      if (pin.layer === "client") {
        if (focusAnchor?.id === pin.id) return true;
        if (stats.hasUnitContracts) {
          return pin.category === "client_contract" || pin.category === "client_onboarding";
        }
        return !pin.isInactiveClient && pin.category !== "lead_negotiation";
      }
      if (hideOtherLeads) {
        return focusAnchor?.id === pin.id;
      }
      return true;
    });
  }, [filteredPins, focusAnchor, hideOtherLeads, pinsState, presentationMode, stats.hasUnitContracts]);

  // Cálculo de clientes ativos ao redor do ponto em foco
  const nearbySummary = useMemo(() => {
    if (!focusAnchor) return null;
    return computeNearbyClients(
      { latitude: focusAnchor.latitude, longitude: focusAnchor.longitude },
      pinsState,
      radiusKm,
      {
        excludeId: focusAnchor.id,
        includeInactive: false,
        onlyContractOrOnboarding: presentationMode && stats.hasUnitContracts,
      },
    );
  }, [focusAnchor, pinsState, presentationMode, radiusKm, stats.hasUnitContracts]);

  const nearbyClientIds = useMemo(
    () => new Set(nearbySummary?.clients.map((item) => item.pin.id) ?? []),
    [nearbySummary],
  );

  // Lista rápida de leads plotados (para seleção instantânea em apresentação)
  const plottedLeads = useMemo(
    () => pinsState.filter((p) => p.layer === "lead"),
    [pinsState],
  );

  const handleSelectPin = useCallback((pin: UnitMapPin) => {
    setCustomFocus(null);
    setSelectedPinId(pin.id);
    setPopupOpen(true);
    setProximityEnabled(true);
    setPickLocationMode(false);
    setSideTab("details");
  }, []);

  const handleClosePopup = useCallback(() => {
    setPopupOpen(false);
  }, []);

  const handlePickCoordinates = useCallback((coords: GeoCoordinates) => {
    setSelectedPinId(null);
    setPopupOpen(false);
    setCustomFocus({
      label: `Ponto selecionado (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`,
      latitude: coords.latitude,
      longitude: coords.longitude,
    });
    setProximityEnabled(true);
    setPickLocationMode(false);
    setSideTab("details");
  }, []);

  const handleClearFocus = useCallback(() => {
    setSelectedPinId(null);
    setPopupOpen(false);
    setCustomFocus(null);
    setProximityEnabled(false);
    setFitRequestKey((k) => k + 1);
  }, []);

  const handleSearchAddress = useCallback(
    (event?: React.FormEvent) => {
      event?.preventDefault();
      const trimmed = addressQuery.trim();
      if (trimmed.length < 3) {
        setAddressSearchError("Digite ao menos 3 caracteres (rua, bairro, cidade ou CEP).");
        return;
      }
      setAddressSearchError(null);
      startAddressSearch(async () => {
        const result = await geocodeMapQueryAction({ query: trimmed });
        if (!result.success) {
          setAddressCandidates([]);
          setAddressSearchError(result.error);
          return;
        }
        setAddressCandidates(result.candidates);
        if (result.candidates.length === 1) {
          const only = result.candidates[0]!;
          setSelectedPinId(null);
          setCustomFocus({
            label: only.label,
            latitude: only.latitude,
            longitude: only.longitude,
          });
          setProximityEnabled(true);
          setAddressCandidates([]);
          setSideTab("details");
        }
      });
    },
    [addressQuery],
  );

  const handleSelectCandidate = useCallback((candidate: GeocodeCandidate) => {
    setSelectedPinId(null);
    setCustomFocus({
      label: candidate.label,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
    });
    setProximityEnabled(true);
    setAddressCandidates([]);
    setAddressSearchError(null);
    setSideTab("details");
  }, []);

  const handleAutoGeocodePending = useCallback(
    async (item: UnitMapPin) => {
      setGeocodingPinId(item.id);
      setGeocodeFeedback(null);
      try {
        if (item.layer === "client" && item.clientId) {
          const result = await geocodeClientPrimaryAddressAction(item.clientId);
          if (!result.success) {
            setGeocodeFeedback({ tone: "error", text: `${item.name}: ${result.error}` });
            return;
          }
          const updatedPin: UnitMapPin = {
            ...item,
            latitude: result.latitude,
            longitude: result.longitude,
            geocodeStatus: "resolved",
            canAutoGeocode: false,
          };
          setGeocodedOverrides((prev) => ({
            ...prev,
            [item.id]: {
              latitude: result.latitude,
              longitude: result.longitude,
              geocodeStatus: "resolved",
            },
          }));
          setGeocodeFeedback({
            tone: "success",
            text: `${item.name} localizado e plotado no mapa.`,
          });
          handleSelectPin(updatedPin);
          router.refresh();
        } else if (item.layer === "lead" && item.accountId) {
          const result = await geocodeCrmAccountLocationAction(item.accountId);
          if (!result.success) {
            setGeocodeFeedback({ tone: "error", text: `${item.name}: ${result.error}` });
            return;
          }
          const updatedPin: UnitMapPin = {
            ...item,
            latitude: result.latitude,
            longitude: result.longitude,
            geocodeStatus: result.geocodeStatus,
            canAutoGeocode: false,
          };
          setGeocodedOverrides((prev) => ({
            ...prev,
            [item.id]: {
              latitude: result.latitude,
              longitude: result.longitude,
              geocodeStatus: result.geocodeStatus,
            },
          }));
          setGeocodeFeedback({
            tone: "success",
            text: `${item.name} localizado e plotado no mapa.`,
          });
          handleSelectPin(updatedPin);
          router.refresh();
        }
      } finally {
        setGeocodingPinId(null);
      }
    },
    [handleSelectPin, router],
  );

  const directionsUrl = selectedPin
    ? buildGoogleMapsDirectionsUrl({
        latitude: selectedPin.latitude,
        longitude: selectedPin.longitude,
        addressLabel: selectedPin.addressLabel,
      })
    : customFocus
      ? buildGoogleMapsDirectionsUrl({
          latitude: customFocus.latitude,
          longitude: customFocus.longitude,
          addressLabel: customFocus.label,
        })
      : null;

  const whatsappUrl = selectedPin ? buildWhatsappUrl(selectedPin.phone) : null;

  return (
    <>
      <PageHeader
        title="Mapa de Clientes"
        description="Visualize todos os clientes da unidade, leads do CRM e cobertura por proximidade para apresentações comerciais."
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={pickLocationMode ? "secondary" : "outline"}
              className="gap-1.5"
              onClick={() => setPickLocationMode((v) => !v)}
            >
              <CrosshairIcon className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                {pickLocationMode ? "Cancelar marcação" : "Marcar ponto"}
              </span>
            </Button>
            <Button size="sm" className="gap-1.5" onClick={openPresentationMode}>
              <PresentationIcon className="size-4" aria-hidden="true" />
              Modo apresentação
            </Button>
          </div>
        }
      />

      {/* ==================== MODO APRESENTAÇÃO (FULLSCREEN OVERLAY) ==================== */}
      {presentationMode ? (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-background"
          role="dialog"
          aria-modal="true"
          aria-label="Modo apresentação do mapa de cobertura"
        >
          {/* Barra superior limpa para apresentação comercial */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-2.5 shadow-xs backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              {data.companyLogoUrl && /^https?:\/\//i.test(data.companyLogoUrl) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={data.companyLogoUrl}
                  alt={data.companyName}
                  className="h-7 w-auto rounded object-contain"
                />
              ) : (
                <FacilaSymbol className="h-7 w-auto" />
              )}
              <div>
                <p className="text-sm font-semibold leading-tight text-navy">{data.companyName}</p>
                <p className="text-[11px] text-muted-foreground">
                  Cobertura de clientes na região
                </p>
              </div>
            </div>

            {/* Seletor rápido de Lead ou Endereço do Prospect */}
            <div className="flex flex-1 flex-wrap items-center justify-center gap-2">
              {plottedLeads.length > 0 ? (
                <Select
                  value={selectedPin?.layer === "lead" ? selectedPin.id : "none"}
                  onValueChange={(value) => {
                    if (value === "none") return;
                    const lead = plottedLeads.find((p) => p.id === value);
                    if (lead) handleSelectPin(lead);
                  }}
                >
                  <SelectTrigger className="h-8 w-52 text-xs">
                    <SelectValue placeholder="Focar lead do CRM..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Selecionar lead do CRM...</SelectItem>
                    {plottedLeads.map((lead) => (
                      <SelectItem key={lead.id} value={lead.id}>
                        {lead.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}

              <form onSubmit={handleSearchAddress} className="relative flex items-center gap-1.5">
                <div className="relative">
                  <SearchIcon
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    value={addressQuery}
                    onChange={(e) => setAddressQuery(e.target.value)}
                    placeholder="Buscar endereço ou CEP do prospect..."
                    className="h-8 w-64 pl-8 text-xs"
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  className="h-8 text-xs"
                  disabled={searchingAddress}
                >
                  {searchingAddress ? (
                    <Loader2Icon className="size-3.5 animate-spin" />
                  ) : (
                    "Simular"
                  )}
                </Button>

                {addressCandidates.length > 0 ? (
                  <div className="absolute left-0 top-10 z-50 w-80 rounded-lg border border-border bg-card p-1.5 shadow-xl">
                    {addressCandidates.map((cand) => (
                      <button
                        key={`${cand.latitude}:${cand.longitude}:${cand.label}`}
                        type="button"
                        onClick={() => handleSelectCandidate(cand)}
                        className="flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs hover:bg-accent"
                      >
                        <MapPinIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
                        <span className="line-clamp-2 text-foreground">{cand.label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </form>

              <Button
                size="sm"
                variant={pickLocationMode ? "default" : "outline"}
                className="h-8 gap-1.5 text-xs"
                onClick={() => setPickLocationMode((v) => !v)}
              >
                <CrosshairIcon className="size-3.5" aria-hidden="true" />
                {pickLocationMode ? "Clique no mapa..." : "Marcar ponto"}
              </Button>
            </div>

            {/* Controles de privacidade LGPD e saída */}
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant={privacyMode ? "secondary" : "outline"}
                className="h-8 gap-1.5 text-xs"
                onClick={() => setPrivacyMode((v) => !v)}
                title="Oculta nomes e contatos dos clientes na tela (LGPD)"
              >
                {privacyMode ? (
                  <EyeOffIcon className="size-3.5 text-navy" aria-hidden="true" />
                ) : (
                  <EyeIcon className="size-3.5 text-primary" aria-hidden="true" />
                )}
                {privacyMode ? "Nomes ocultos (LGPD)" : "Nomes visíveis"}
              </Button>

              {data.crmEnabled ? (
                <Button
                  size="sm"
                  variant={hideOtherLeads ? "secondary" : "outline"}
                  className="h-8 text-xs"
                  onClick={() => setHideOtherLeads((v) => !v)}
                  title="Esconde outros leads do CRM durante a apresentação"
                >
                  {hideOtherLeads ? "Só clientes + foco" : "Mostrando leads"}
                </Button>
              ) : null}

              <Button
                size="icon"
                variant="outline"
                className="size-8"
                onClick={toggleBrowserFullscreen}
                title={isBrowserFullscreen ? "Sair da tela cheia" : "Tela cheia do navegador"}
                aria-label={isBrowserFullscreen ? "Sair da tela cheia" : "Tela cheia do navegador"}
              >
                {isBrowserFullscreen ? (
                  <Minimize2Icon className="size-3.5" />
                ) : (
                  <Maximize2Icon className="size-3.5" />
                )}
              </Button>

              <Button
                size="sm"
                variant="outline"
                className="h-8 gap-1 text-xs"
                onClick={closePresentationMode}
              >
                <XIcon className="size-3.5" aria-hidden="true" />
                Sair
              </Button>
            </div>
          </div>

          {addressSearchError ? (
            <div className="border-b border-destructive/20 bg-destructive/5 px-4 py-1.5 text-center text-xs text-destructive">
              {addressSearchError}
            </div>
          ) : null}

          {/* Área principal do mapa em tela cheia */}
          <div className="relative flex-1">
            <UnitMapCanvas
              pins={mapVisiblePins}
              defaultCenter={data.defaultCenter}
              focusAnchor={focusAnchor}
              selectedPin={popupOpen ? selectedPin : null}
              nearbyClientIds={nearbyClientIds}
              radiusKm={radiusKm}
              proximityEnabled={proximityEnabled}
              pickLocationMode={pickLocationMode}
              presentationMode
              privacyMode={privacyMode}
              basemap={basemap}
              onBasemapChange={setBasemap}
              onSelectPin={handleSelectPin}
              onClosePopup={handleClosePopup}
              onPickCoordinates={handlePickCoordinates}
              fitRequestKey={fitRequestKey}
              className="h-full w-full"
            />

            {/* Banner quando aguardando clique no mapa */}
            {pickLocationMode ? (
              <div className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2">
                <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-primary/30 bg-navy px-4 py-2 text-xs font-medium text-primary-foreground shadow-lg">
                  <CrosshairIcon className="size-4 text-sky" aria-hidden="true" />
                  Clique no endereço do cliente/lead no mapa para medir nossa presença ao redor
                  <button
                    type="button"
                    onClick={() => setPickLocationMode(false)}
                    className="ml-1 rounded-full bg-card/15 p-0.5 hover:bg-card/25"
                    aria-label="Cancelar"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </div>
              </div>
            ) : null}

            {/* Card flutuante executivo de Prova Social */}
            <div className="absolute left-4 top-4 z-20 flex items-start gap-2">
              {presentationCardOpen ? (
                <Card className="w-[340px] max-w-[calc(100vw-2rem)] border-border/90 bg-card/95 shadow-xl backdrop-blur-md">
                  <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        {focusAnchor ? "Nossa presença ao redor" : "Cobertura da unidade"}
                      </p>
                      <CardTitle className="mt-0.5 truncate text-base text-navy">
                        {focusAnchor ? focusAnchor.label : data.companyName}
                      </CardTitle>
                      {selectedPin ? (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              PIN_CATEGORY_STYLES[selectedPin.category].badgeClass
                            }`}
                          >
                            {PIN_CATEGORY_STYLES[selectedPin.category].label}
                          </span>
                          {selectedPin.contractServices.slice(0, 2).map((service) => (
                            <span
                              key={service}
                              className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-secondary-foreground"
                            >
                              {service}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 shrink-0"
                      onClick={() => setPresentationCardOpen(false)}
                      title="Recolher painel"
                      aria-label="Recolher painel"
                    >
                      <ChevronLeftIcon className="size-4" />
                    </Button>
                  </CardHeader>

                  <CardContent className="space-y-3.5 text-xs">
                    {focusAnchor && nearbySummary ? (
                      <>
                        {/* Hero KPI de Prova Social */}
                        <div className="rounded-lg border border-primary/20 bg-accent/55 p-3.5">
                          <div className="flex items-baseline gap-2">
                            <span className="text-4xl font-extrabold tracking-tight text-navy">
                              {nearbySummary.totalCount}
                            </span>
                            <div className="leading-tight">
                              <p className="text-sm font-semibold text-foreground">
                                {nearbySummary.totalCount === 1
                                  ? "cliente ativo"
                                  : "clientes ativos"}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                num raio de{" "}
                                <strong className="text-navy">
                                  {formatRadiusLabel(radiusKm)}
                                </strong>
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 grid grid-cols-2 gap-2">
                            <div className="rounded-md bg-card/90 px-2.5 py-1.5">
                              <p className="text-[10px] text-muted-foreground">Com contrato ativo</p>
                              <p className="text-sm font-bold text-success">
                                {nearbySummary.contractCount}
                              </p>
                            </div>
                            <div className="rounded-md bg-card/90 px-2.5 py-1.5">
                              <p className="text-[10px] text-muted-foreground">Mais próximo</p>
                              <p className="text-sm font-bold text-navy">
                                {nearbySummary.closestDistanceKm !== null
                                  ? formatDistanceKm(nearbySummary.closestDistanceKm)
                                  : "—"}
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Seletor rápido de raio */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-medium text-muted-foreground">
                            Ajustar raio de cobertura
                          </p>
                          <div className="grid grid-cols-6 gap-1">
                            {PROXIMITY_RADIUS_OPTIONS_KM.map((km) => (
                              <button
                                key={km}
                                type="button"
                                onClick={() => {
                                  setRadiusKm(km);
                                  setProximityEnabled(true);
                                }}
                                className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                                  radiusKm === km
                                    ? "bg-primary text-primary-foreground shadow-xs"
                                    : "bg-muted text-muted-foreground hover:bg-accent hover:text-navy"
                                }`}
                              >
                                {formatRadiusLabel(km)}
                              </button>
                            ))}
                          </div>
                        </div>

                        {nearbySummary.neighborhoods.length > 0 ? (
                          <div className="space-y-1">
                            <p className="text-[11px] font-medium text-muted-foreground">
                              Bairros atendidos no raio
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {nearbySummary.neighborhoods.map((nb) => (
                                <span
                                  key={nb}
                                  className="rounded-full bg-sky/45 px-2 py-0.5 text-[11px] font-medium text-navy"
                                >
                                  {nb}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {/* Lista compacta de clientes próximos */}
                        <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                          {nearbySummary.clients.length === 0 ? (
                            <p className="rounded-md border border-dashed p-3 text-center text-muted-foreground">
                              Nenhum cliente ativo em {formatRadiusLabel(radiusKm)}. Experimente
                              ampliar o raio acima.
                            </p>
                          ) : (
                            nearbySummary.clients.slice(0, 15).map((item, idx) => (
                              <div
                                key={item.pin.id}
                                className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-background/70 px-2.5 py-1.5"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={`size-2 shrink-0 rounded-full ${
                                      PIN_CATEGORY_STYLES[item.pin.category].dotClass
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate font-medium text-foreground">
                                      {privacyMode
                                        ? `${
                                            item.pin.hasActiveContract
                                              ? "Cliente c/ contrato"
                                              : item.pin.hasPendingActivationContract
                                                ? "Em implantação"
                                                : "Cliente ativo"
                                          } #${idx + 1}`
                                        : item.pin.name}
                                    </p>
                                    {item.pin.neighborhood || item.pin.city ? (
                                      <p className="truncate text-[10px] text-muted-foreground">
                                        {[item.pin.neighborhood, item.pin.city]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </p>
                                    ) : null}
                                  </div>
                                </div>
                                <span className="shrink-0 font-mono text-[11px] font-semibold text-navy">
                                  {formatDistanceKm(item.distanceKm)}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-3">
                        <div className="rounded-lg border border-primary/20 bg-accent/55 p-3.5">
                          <div className="flex items-baseline gap-2">
                            <span className="text-4xl font-extrabold tracking-tight text-navy">
                              {stats.presentationClientsPlotted}
                            </span>
                            <div className="leading-tight">
                              <p className="text-sm font-semibold text-foreground">
                                clientes ativos no mapa
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {stats.contractClientsPlotted} com contrato
                                {stats.onboardingClientsPlotted > 0
                                  ? ` · ${stats.onboardingClientsPlotted} em implantação`
                                  : ""}{" "}
                                · {stats.citiesCount}{" "}
                                {stats.citiesCount === 1 ? "cidade" : "cidades"}
                              </p>
                            </div>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Selecione um <strong>lead do CRM</strong>, pesquise o{" "}
                          <strong>endereço do prospect</strong> na barra superior ou clique em{" "}
                          <strong>Marcar ponto</strong> para destacar a quantidade de clientes
                          ativos ao redor.
                        </p>
                      </div>
                    )}

                    {/* Legenda minimalista de apresentação */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px] text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="flex size-4 items-center justify-center rounded-full bg-success text-primary-foreground">
                            <ShieldCheckIcon className="size-2.5" />
                          </span>
                          Contrato
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                            <RocketIcon className="size-2.5" />
                          </span>
                          Em implantação
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="flex size-4 items-center justify-center rounded-full bg-warning text-primary-foreground">
                            <TargetIcon className="size-2.5" />
                          </span>
                          Lead
                        </span>
                      </div>
                      {focusAnchor ? (
                        <button
                          type="button"
                          onClick={handleClearFocus}
                          className="font-medium text-primary hover:underline"
                        >
                          Ver unidade inteira
                        </button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Button
                  size="sm"
                  className="gap-1.5 shadow-lg"
                  onClick={() => setPresentationCardOpen(true)}
                >
                  <ChevronRightIcon className="size-4" />
                  {focusAnchor && nearbySummary
                    ? `${nearbySummary.totalCount} clientes em ${formatRadiusLabel(radiusKm)}`
                    : "Mostrar cobertura"}
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* ==================== MODO OPERACIONAL / COMERCIAL NORMAL ==================== */}
      <div className="space-y-4">
        {/* KPIs da Unidade */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Clientes ativos no mapa</p>
                <p className="mt-1 text-2xl font-bold text-navy">{stats.activeClientsPlotted}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px]">
                  <span className="text-success">
                    {stats.contractClientsPlotted} com contrato ativo
                  </span>
                  {stats.onboardingClientsPlotted > 0 ? (
                    <span className="text-primary">
                      · {stats.onboardingClientsPlotted} em implantação
                    </span>
                  ) : null}
                  {stats.noContractClientsPlotted > 0 ? (
                    <span className="text-destructive">
                      · {stats.noContractClientsPlotted} sem contrato
                    </span>
                  ) : null}
                </p>
              </div>
              <div className="flex size-10 items-center justify-center rounded-lg bg-success-soft text-success">
                <ShieldCheckIcon className="size-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Leads do CRM no mapa</p>
                <p className="mt-1 text-2xl font-bold text-foreground">
                  {data.crmEnabled ? stats.leadsPlotted : "—"}
                </p>
                <p className="mt-0.5 text-[11px] text-warning">
                  {data.crmEnabled
                    ? `${stats.negotiationLeadsPlotted} em negociação aberta`
                    : "Módulo CRM desativado"}
                </p>
              </div>
              <div className="flex size-10 items-center justify-center rounded-lg bg-warning-soft text-warning">
                <TargetIcon className="size-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-4">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Cobertura territorial</p>
                <p className="mt-1 text-2xl font-bold text-foreground">{stats.coveragePercent}%</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {stats.citiesCount} {stats.citiesCount === 1 ? "cidade" : "cidades"} atendidas
                </p>
              </div>
              <div className="flex size-10 items-center justify-center rounded-lg bg-accent text-primary">
                <RadarIcon className="size-5" aria-hidden="true" />
              </div>
            </CardContent>
          </Card>

          <button
            type="button"
            onClick={() => setSideTab("pending")}
            className="text-left"
          >
            <Card className="h-full transition-colors hover:border-primary/40">
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Sem coordenadas</p>
                  <p className="mt-1 text-2xl font-bold text-foreground">{stats.totalMissing}</p>
                  <p className="mt-0.5 text-[11px] text-primary">
                    {stats.totalMissing > 0
                      ? "Clique para localizar e plotar"
                      : "Base 100% geolocalizada"}
                  </p>
                </div>
                <div className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <MapPinIcon className="size-5" aria-hidden="true" />
                </div>
              </CardContent>
            </Card>
          </button>
        </div>

        {/* Barra de Filtros e Legenda Visual */}
        <Card>
          <CardContent className="space-y-3 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              {/* Filtro por Camada */}
              <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 text-xs">
                {(
                  [
                    { id: "all", label: "Todos" },
                    { id: "client", label: "Clientes" },
                    ...(data.crmEnabled ? ([{ id: "lead", label: "Leads CRM" }] as const) : []),
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLayerFilter(item.id)}
                    className={`rounded px-2.5 py-1 font-medium transition-colors ${
                      layerFilter === item.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Busca rápida na carteira/leads */}
              <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
                <SearchIcon
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar cliente, lead, bairro ou cidade..."
                  className="h-8 pl-8 pr-7 text-xs"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label="Limpar busca"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                ) : null}
              </div>

              {/* Filtro por Cidade */}
              {data.cities.length > 1 ? (
                <Select value={cityFilter} onValueChange={setCityFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="Todas as cidades" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as cidades</SelectItem>
                    {data.cities.map((city) => (
                      <SelectItem key={city} value={city}>
                        {city}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}

              {/* Filtro por Responsável (admin/gestor) */}
              {data.canManageTeam && data.owners.length > 0 ? (
                <Select value={ownerFilter} onValueChange={setOwnerFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs">
                    <SelectValue placeholder="Todos responsáveis" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos responsáveis</SelectItem>
                    <SelectItem value="unassigned">Sem responsável</SelectItem>
                    {data.owners.map((owner) => (
                      <SelectItem key={owner.userId} value={owner.userId}>
                        {owner.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}

              {/* Chips rápidos */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOnlyActiveContracts((v) => !v)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    onlyActiveContracts
                      ? "border-success bg-success-soft text-success"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Com contrato
                </button>

                {data.crmEnabled ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setOnlyOpenOpportunities((v) => !v)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        onlyOpenOpportunities
                          ? "border-warning bg-warning-soft text-warning"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Negócio aberto
                    </button>
                    <button
                      type="button"
                      onClick={() => setOnlyVisitsToday((v) => !v)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        onlyVisitsToday
                          ? "border-primary bg-accent text-primary"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Visitas hoje
                    </button>
                  </>
                ) : null}

                <button
                  type="button"
                  onClick={() => setIncludeInactiveClients((v) => !v)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    includeInactiveClients
                      ? "border-border bg-secondary text-secondary-foreground"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {includeInactiveClients ? "Mostrando inativos" : "Inativos ocultos"}
                </button>
              </div>
            </div>

            {/* Legenda de Ícones e Cores (clicável para filtrar) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                {PIN_CATEGORY_ORDER.filter((cat) => {
                  if (cat === "lead_prospect") return data.crmEnabled;
                  if (cat === "lead_negotiation") {
                    return data.crmEnabled || stats.pendingSignatureClientsPlotted > 0;
                  }
                  return true;
                }).map((cat) => {
                  const style = PIN_CATEGORY_STYLES[cat];
                  const Icon = style.icon;
                  const isActive = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      title={`${style.description} — clique para filtrar`}
                      onClick={() => setCategoryFilter((cur) => (cur === cat ? null : cat))}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 transition-colors ${
                        isActive
                          ? "border-primary bg-accent text-navy ring-1 ring-primary/30"
                          : "border-transparent hover:border-border hover:bg-muted/50"
                      }`}
                    >
                      <span
                        className={`flex size-4.5 items-center justify-center rounded-full shadow-xs ${style.pinClass}`}
                        aria-hidden="true"
                      >
                        <Icon className="size-2.5" />
                      </span>
                      <span className="font-medium text-foreground">{style.label}</span>
                    </button>
                  );
                })}
                {categoryFilter ? (
                  <button
                    type="button"
                    onClick={() => setCategoryFilter(null)}
                    className="ml-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-medium text-primary hover:underline"
                  >
                    <XIcon className="size-3" />
                    Limpar filtro
                  </button>
                ) : null}
              </div>

              <span className="text-[11px] text-muted-foreground">
                Exibindo <strong className="text-foreground">{filteredPins.length}</strong> de{" "}
                <strong className="text-foreground">{pinsState.length}</strong> pinos
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Área Principal: Mapa (8 cols) + Painel Lateral (4 cols) */}
        <div className="grid gap-4 xl:grid-cols-12">
          {/* Mapa Interativo */}
          <div className="relative overflow-hidden rounded-lg border border-border bg-card xl:col-span-8">
            {/* Banner flutuante de Proximidade ou Marcação */}
            {pickLocationMode ? (
              <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2">
                <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-primary/30 bg-navy px-3.5 py-1.5 text-xs font-medium text-primary-foreground shadow-lg">
                  <CrosshairIcon className="size-3.5 text-sky" aria-hidden="true" />
                  Clique em qualquer ponto do mapa para analisar clientes ao redor
                  <button
                    type="button"
                    onClick={() => setPickLocationMode(false)}
                    className="ml-1 rounded-full bg-card/15 p-0.5 hover:bg-card/25"
                    aria-label="Cancelar"
                  >
                    <XIcon className="size-3" />
                  </button>
                </div>
              </div>
            ) : focusAnchor && proximityEnabled && nearbySummary ? (
              <div className="pointer-events-none absolute left-3 right-14 top-3 z-20 flex flex-wrap items-center gap-2">
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-card/95 px-3 py-1.5 text-xs shadow-md backdrop-blur-sm">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-navy">
                    <RadarIcon className="size-3.5 text-primary" aria-hidden="true" />
                    <strong>{nearbySummary.totalCount}</strong>{" "}
                    {nearbySummary.totalCount === 1 ? "cliente ativo" : "clientes ativos"} em{" "}
                    <strong>{formatRadiusLabel(radiusKm)}</strong>
                  </span>

                  <div className="hidden items-center gap-1 sm:inline-flex">
                    {PROXIMITY_RADIUS_OPTIONS_KM.slice(0, 5).map((km) => (
                      <button
                        key={km}
                        type="button"
                        onClick={() => setRadiusKm(km)}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                          radiusKm === km
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {formatRadiusLabel(km)}
                      </button>
                    ))}
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-6 gap-1 px-2 text-[11px]"
                    onClick={openPresentationMode}
                  >
                    <PresentationIcon className="size-3" aria-hidden="true" />
                    Apresentar
                  </Button>

                  <button
                    type="button"
                    onClick={handleClearFocus}
                    className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    title="Limpar foco e mostrar toda a unidade"
                    aria-label="Limpar foco"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </div>
              </div>
            ) : null}

            <UnitMapCanvas
              pins={mapVisiblePins}
              defaultCenter={data.defaultCenter}
              focusAnchor={focusAnchor}
              selectedPin={!presentationMode && popupOpen ? selectedPin : null}
              nearbyClientIds={nearbyClientIds}
              radiusKm={radiusKm}
              proximityEnabled={proximityEnabled}
              pickLocationMode={pickLocationMode}
              presentationMode={false}
              privacyMode={false}
              basemap={basemap}
              onBasemapChange={setBasemap}
              onSelectPin={handleSelectPin}
              onClosePopup={handleClosePopup}
              onPickCoordinates={handlePickCoordinates}
              fitRequestKey={fitRequestKey}
              className="h-[540px] w-full lg:h-[640px]"
            />
          </div>

          {/* Painel Lateral (Proximidade & Ficha | Lista | Pendentes) */}
          <div className="flex flex-col gap-3 xl:col-span-4">
            {/* Abas do painel */}
            <div className="grid grid-cols-3 rounded-lg border border-border bg-muted/40 p-1 text-xs">
              {(
                [
                  { id: "details", label: "Proximidade" },
                  { id: "list", label: `Lista (${filteredPins.length})` },
                  { id: "pending", label: `Pendentes (${filteredMissing.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSideTab(tab.id)}
                  className={`rounded-md px-2 py-1.5 font-medium transition-colors ${
                    sideTab === tab.id
                      ? "bg-card text-navy shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* ================= ABA 1: PROXIMIDADE & FICHA ================= */}
            {sideTab === "details" ? (
              <div className="space-y-3">
                {/* Simulador de Endereço de Lead */}
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-1.5 text-sm text-navy">
                      <SearchIcon className="size-4 text-primary" aria-hidden="true" />
                      Simular endereço de lead
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <form onSubmit={handleSearchAddress} className="flex gap-1.5">
                      <Input
                        value={addressQuery}
                        onChange={(e) => setAddressQuery(e.target.value)}
                        placeholder="Rua, bairro, cidade ou CEP..."
                        className="h-8 text-xs"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        className="h-8 shrink-0 text-xs"
                        disabled={searchingAddress}
                      >
                        {searchingAddress ? (
                          <Loader2Icon className="size-3.5 animate-spin" />
                        ) : (
                          "Buscar"
                        )}
                      </Button>
                    </form>

                    {addressSearchError ? (
                      <p className="text-[11px] text-destructive">{addressSearchError}</p>
                    ) : null}

                    {addressCandidates.length > 0 ? (
                      <div className="space-y-1 rounded-md border border-border bg-muted/20 p-1.5">
                        <p className="px-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          Escolha o endereço exato
                        </p>
                        {addressCandidates.map((cand) => (
                          <button
                            key={`${cand.latitude}:${cand.longitude}:${cand.label}`}
                            type="button"
                            onClick={() => handleSelectCandidate(cand)}
                            className="flex w-full items-start gap-1.5 rounded px-2 py-1.5 text-left text-xs transition-colors hover:bg-accent"
                          >
                            <MapPinIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <span className="text-foreground">{cand.label}</span>
                          </button>
                        ))}
                      </div>
                    ) : null}

                    {!focusAnchor && plottedLeads.length > 0 ? (
                      <div className="pt-1">
                        <p className="mb-1.5 text-[11px] text-muted-foreground">
                          Ou foque rapidamente um lead do CRM:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {plottedLeads.slice(0, 4).map((lead) => (
                            <button
                              key={lead.id}
                              type="button"
                              onClick={() => handleSelectPin(lead)}
                              className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning-soft/70 px-2.5 py-0.5 text-[11px] font-medium text-warning transition-colors hover:bg-warning-soft"
                            >
                              <TargetIcon className="size-3" aria-hidden="true" />
                              <span className="max-w-[140px] truncate">{lead.name}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                {/* Card de Análise de Proximidade */}
                {focusAnchor && nearbySummary ? (
                  <Card className="border-primary/30">
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">
                            Clientes ativos ao redor
                          </p>
                          <CardTitle className="mt-0.5 truncate text-sm text-navy">
                            {focusAnchor.label}
                          </CardTitle>
                        </div>
                        <button
                          type="button"
                          onClick={() => setProximityEnabled((v) => !v)}
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                            proximityEnabled
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {proximityEnabled ? "Raio ativo" : "Mostrar raio"}
                        </button>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      {/* Raio pills */}
                      <div className="grid grid-cols-6 gap-1">
                        {PROXIMITY_RADIUS_OPTIONS_KM.map((km) => (
                          <button
                            key={km}
                            type="button"
                            onClick={() => {
                              setRadiusKm(km);
                              setProximityEnabled(true);
                            }}
                            className={`rounded py-1 text-[11px] font-semibold transition-colors ${
                              radiusKm === km
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground hover:bg-accent hover:text-navy"
                            }`}
                          >
                            {formatRadiusLabel(km)}
                          </button>
                        ))}
                      </div>

                      {/* Destaque quantitativo */}
                      <div className="flex items-center justify-between gap-3 rounded-lg bg-accent/60 p-3">
                        <div>
                          <p className="text-2xl font-extrabold leading-none text-navy">
                            {nearbySummary.totalCount}
                          </p>
                          <p className="mt-1 text-[11px] font-medium text-foreground">
                            {nearbySummary.totalCount === 1
                              ? "cliente ativo no raio"
                              : "clientes ativos no raio"}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {nearbySummary.contractCount} c/ contrato ·{" "}
                            {nearbySummary.closestDistanceKm !== null
                              ? `mais próximo a ${formatDistanceKm(nearbySummary.closestDistanceKm)}`
                              : "nenhum no raio atual"}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          className="h-8 shrink-0 gap-1.5 text-xs"
                          onClick={openPresentationMode}
                        >
                          <PresentationIcon className="size-3.5" aria-hidden="true" />
                          Apresentar
                        </Button>
                      </div>

                      {/* Lista de clientes próximos */}
                      {nearbySummary.clients.length > 0 ? (
                        <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                          {nearbySummary.clients.map(({ pin, distanceKm }) => {
                            const style = PIN_CATEGORY_STYLES[pin.category];
                            return (
                              <button
                                key={pin.id}
                                type="button"
                                onClick={() => handleSelectPin(pin)}
                                className="flex w-full items-center justify-between gap-2 rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/40"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span
                                    className={`size-2 shrink-0 rounded-full ${style.dotClass}`}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate font-medium text-foreground">
                                      {pin.name}
                                    </p>
                                    <p className="truncate text-[10px] text-muted-foreground">
                                      {[pin.neighborhood, pin.city].filter(Boolean).join(" · ") ||
                                        pin.addressLabel}
                                    </p>
                                  </div>
                                </div>
                                <span className="shrink-0 font-mono text-[11px] font-semibold text-navy">
                                  {formatDistanceKm(distanceKm)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="rounded-md border border-dashed p-3 text-center text-[11px] text-muted-foreground">
                          Nenhum cliente ativo encontrado dentro de {formatRadiusLabel(radiusKm)}.
                          Aumente o raio acima para ampliar a busca.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ) : (
                  <Card>
                    <CardContent className="flex flex-col items-center gap-2 p-5 text-center">
                      <UsersIcon className="size-7 text-muted-foreground/60" aria-hidden="true" />
                      <p className="text-xs font-semibold text-foreground">
                        Selecione um lead ou cliente no mapa
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Clique em qualquer pino, simule um endereço acima ou use{" "}
                        <strong>Marcar ponto</strong> para calcular quantos clientes ativos estão ao
                        redor.
                      </p>
                    </CardContent>
                  </Card>
                )}

                {/* Ficha do Registro Selecionado */}
                {selectedPin ? (
                  <Card>
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <CardTitle className="truncate text-sm text-foreground">
                            {selectedPin.name}
                          </CardTitle>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                PIN_CATEGORY_STYLES[selectedPin.category].badgeClass
                              }`}
                            >
                              {PIN_CATEGORY_STYLES[selectedPin.category].label}
                            </span>
                            {selectedPin.hasActiveContract && selectedPin.activeContractCount > 1 ? (
                              <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                                {selectedPin.activeContractCount} contratos
                              </span>
                            ) : null}
                            {selectedPin.hasVisitToday ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-primary">
                                <CalendarIcon className="size-2.5" />
                                Visita hoje
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2.5 text-xs">
                      <p className="flex items-start gap-1.5 text-muted-foreground">
                        <MapPinIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {selectedPin.addressLabel}{" "}
                          <span className="opacity-70">
                            (
                            {selectedPin.addressSource === "visit"
                              ? "endereço visita CRM"
                              : "cadastro ERP"}
                            )
                          </span>
                        </span>
                      </p>

                      {selectedPin.contractServices.length > 0 ? (
                        <div className="flex items-start gap-1.5">
                          <FileCheck2Icon
                            className="mt-0.5 size-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <div className="flex flex-wrap gap-1">
                            {selectedPin.contractServices.map((service) => (
                              <span
                                key={service}
                                className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground"
                              >
                                {service}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {selectedPin.layer === "client" && selectedPin.clientSinceIso ? (
                        (() => {
                          const tenure = formatClientTenureLabel(selectedPin.clientSinceIso, {
                            isOnboarding: selectedPin.category === "client_onboarding",
                          });
                          return tenure ? (
                            <p className="flex items-center gap-1.5 text-[11px] text-foreground">
                              <CalendarIcon
                                className="size-3.5 shrink-0 text-navy/70"
                                aria-hidden="true"
                              />
                              <span className="font-medium">{tenure}</span>
                            </p>
                          ) : null;
                        })()
                      ) : null}

                      {selectedPin.layer === "client" ? (
                        (() => {
                          const nps = classifyNpsScore(selectedPin.npsScore);
                          const npsClass =
                            nps?.zone === "promoter"
                              ? "bg-success-soft text-success"
                              : nps?.zone === "passive"
                                ? "bg-warning-soft text-warning"
                                : "bg-destructive/10 text-destructive";
                          return (
                            <div className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/35 px-2.5 py-1.5 text-[11px]">
                              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                                <StarIcon
                                  className={`size-3.5 ${nps ? "fill-warning text-warning" : "text-muted-foreground/70"}`}
                                  aria-hidden="true"
                                />
                                NPS do cliente
                              </span>
                              {nps ? (
                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${npsClass}`}>
                                  {nps.formatted} · {nps.label}
                                </span>
                              ) : (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  Sem avaliação
                                </span>
                              )}
                            </div>
                          );
                        })()
                      ) : null}

                      {selectedPin.ownerName || selectedPin.segment ? (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                          {selectedPin.ownerName ? (
                            <span>Responsável: {selectedPin.ownerName}</span>
                          ) : null}
                          {selectedPin.segment ? <span>Segmento: {selectedPin.segment}</span> : null}
                        </div>
                      ) : null}

                      {selectedPin.category === "client_onboarding" ? (
                        <div className="flex items-start gap-2 rounded-md border border-primary/25 bg-accent/60 p-2 text-navy">
                          <RocketIcon className="mt-0.5 size-3.5 shrink-0 text-primary" />
                          <p className="text-[11px]">
                            Contrato ganho em fase de <strong>implantação</strong> (ainda não
                            ativado para faturamento).
                          </p>
                        </div>
                      ) : null}

                      {selectedPin.layer === "client" &&
                      selectedPin.category === "lead_negotiation" &&
                      selectedPin.hasPendingSignatureContract ? (
                        <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-soft/50 p-2 text-foreground">
                          <TargetIcon className="mt-0.5 size-3.5 shrink-0 text-warning" />
                          <p className="text-[11px]">
                            Contrato <strong>aguardando assinatura</strong> das partes.
                          </p>
                        </div>
                      ) : null}

                      {selectedPin.category === "client_no_contract" ? (
                        <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-destructive">
                          <AlertTriangleIcon className="mt-0.5 size-3.5 shrink-0" />
                          <p className="text-[11px]">
                            {selectedPin.hasSuspendedContract
                              ? "Cliente com contrato suspenso (sem contrato ativo vigente)."
                              : selectedPin.hasDraftContract
                                ? "Cliente possui apenas contrato em rascunho."
                                : "Cliente ativo na base sem contrato cadastrado."}
                          </p>
                        </div>
                      ) : null}

                      {selectedPin.openOpportunityTitle ? (
                        <div className="rounded-md border border-warning/30 bg-warning-soft/50 p-2">
                          <p className="font-medium text-foreground">
                            Negócio aberto: {selectedPin.openOpportunityTitle}
                          </p>
                          {selectedPin.openOpportunityStageName ? (
                            <p className="text-[11px] text-muted-foreground">
                              Etapa: {selectedPin.openOpportunityStageName}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {directionsUrl ? (
                          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" asChild>
                            <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                              <NavigationIcon className="size-3" />
                              Rota
                            </a>
                          </Button>
                        ) : null}
                        {whatsappUrl ? (
                          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" asChild>
                            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                              <MessageCircleIcon className="size-3 text-success" />
                              WhatsApp
                            </a>
                          </Button>
                        ) : null}
                        {selectedPin.openOpportunityId ? (
                          <Button size="sm" className="h-7 gap-1 text-xs" asChild>
                            <Link href={`/crm/opportunities/${selectedPin.openOpportunityId}`}>
                              Abrir negócio
                            </Link>
                          </Button>
                        ) : selectedPin.accountId ? (
                          <Button size="sm" className="h-7 gap-1 text-xs" asChild>
                            <Link href={`/crm/accounts/${selectedPin.accountId}`}>
                              Ficha CRM
                            </Link>
                          </Button>
                        ) : null}
                        {selectedPin.clientId ? (
                          <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" asChild>
                            <Link href={`/clients/${selectedPin.clientId}`}>
                              Cliente ERP
                              <ExternalLinkIcon className="size-3" />
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            ) : null}

            {/* ================= ABA 2: LISTA DE PINOS PLOTADOS ================= */}
            {sideTab === "list" ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-navy">
                    Registros no mapa ({filteredPins.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="max-h-[540px] space-y-1.5 overflow-y-auto pr-2">
                  {filteredPins.length === 0 ? (
                    <p className="py-6 text-center text-xs text-muted-foreground">
                      Nenhum registro geolocalizado corresponde aos filtros atuais.
                    </p>
                  ) : (
                    filteredPins.map((pin) => {
                      const style = PIN_CATEGORY_STYLES[pin.category];
                      const Icon = style.icon;
                      const isSelected = selectedPin?.id === pin.id;

                      return (
                        <button
                          key={pin.id}
                          type="button"
                          onClick={() => handleSelectPin(pin)}
                          className={`flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left text-xs transition-colors ${
                            isSelected
                              ? "border-primary bg-accent/60"
                              : "border-border bg-card hover:bg-muted/40"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${style.pinClass}`}
                            aria-hidden="true"
                          >
                            <Icon className="size-3" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate font-semibold text-foreground">{pin.name}</p>
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${style.badgeClass}`}
                              >
                                {style.shortLabel}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {pin.addressLabel}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            ) : null}

            {/* ================= ABA 3: LOCALIZAÇÃO PENDENTE ================= */}
            {sideTab === "pending" ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-navy">
                    Sem coordenadas no mapa ({filteredMissing.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {geocodeFeedback ? (
                    <div
                      className={`rounded-md border px-2.5 py-2 text-xs ${
                        geocodeFeedback.tone === "success"
                          ? "border-success/30 bg-success-soft text-success"
                          : "border-destructive/30 bg-destructive/5 text-destructive"
                      }`}
                    >
                      {geocodeFeedback.text}
                    </div>
                  ) : null}

                  <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
                    {filteredMissing.length === 0 ? (
                      <div className="flex flex-col items-center gap-1.5 py-6 text-center text-xs text-muted-foreground">
                        <SparklesIcon className="size-6 text-success" aria-hidden="true" />
                        <p className="font-medium text-foreground">
                          Todos os registros filtrados estão no mapa!
                        </p>
                      </div>
                    ) : (
                      filteredMissing.map((item) => {
                        const style = PIN_CATEGORY_STYLES[item.category];
                        const canGeocodeThis =
                          data.hasGeocoder &&
                          item.canAutoGeocode &&
                          ((item.layer === "client" && data.canManageClients) ||
                            (item.layer === "lead" && data.canManageCrm));
                        const isBusy = geocodingPinId === item.id;

                        return (
                          <div
                            key={item.id}
                            className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`size-2 shrink-0 rounded-full ${style.dotClass}`}
                                  aria-hidden="true"
                                />
                                <p className="truncate font-semibold text-foreground">
                                  {item.name}
                                </p>
                              </div>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {item.addressLabel}
                              </p>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {canGeocodeThis ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-7 gap-1 px-2 text-[11px]"
                                  disabled={isBusy}
                                  onClick={() => handleAutoGeocodePending(item)}
                                >
                                  {isBusy ? (
                                    <Loader2Icon className="size-3 animate-spin" />
                                  ) : (
                                    <RefreshCwIcon className="size-3" />
                                  )}
                                  Localizar
                                </Button>
                              ) : null}

                              {item.accountId ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  asChild
                                >
                                  <Link href={`/crm/accounts/${item.accountId}`}>Ajustar</Link>
                                </Button>
                              ) : item.clientId ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-[11px]"
                                  asChild
                                >
                                  <Link href={`/clients/${item.clientId}`}>Editar</Link>
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
