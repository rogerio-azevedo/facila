"use client";

import "mapbox-gl/dist/mapbox-gl.css";

import Link from "next/link";
import {
  AlertTriangleIcon,
  CalendarIcon,
  CrosshairIcon,
  ExternalLinkIcon,
  FileCheck2Icon,
  LocateFixedIcon,
  MapPinIcon,
  MapPinOffIcon,
  MaximizeIcon,
  NavigationIcon,
  StarIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map, {
  Layer,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  Source,
  type MapMouseEvent,
  type MapRef,
  type ViewStateChangeEvent,
} from "react-map-gl/mapbox";

import {
  MAP_BASEMAP_STYLES,
  PIN_CATEGORY_STYLES,
  type MapBasemapStyleId,
} from "@/components/maps/pin-styles";
import { buildGoogleMapsDirectionsUrl } from "@/lib/crm-helpers";
import {
  classifyNpsScore,
  clusterMapPins,
  computeBoundsForCircle,
  computeBoundsForPoints,
  createGeodesicCircleGeoJson,
  createProximityLinesGeoJson,
  formatClientTenureLabel,
  isValidCoordinatePair,
  type GeoCoordinates,
  type UnitMapPin,
} from "@/lib/geo-helpers";

export type MapFocusAnchor = {
  id: string | null;
  label: string;
  latitude: number;
  longitude: number;
  isCustomPoint: boolean;
  layer: "lead" | "client" | "custom";
};

export type UnitMapCanvasProps = {
  pins: UnitMapPin[];
  defaultCenter: GeoCoordinates | null;
  focusAnchor: MapFocusAnchor | null;
  selectedPin?: UnitMapPin | null;
  nearbyClientIds: ReadonlySet<string>;
  radiusKm: number;
  proximityEnabled: boolean;
  pickLocationMode: boolean;
  presentationMode: boolean;
  privacyMode: boolean;
  basemap: MapBasemapStyleId;
  onBasemapChange: (style: MapBasemapStyleId) => void;
  onSelectPin: (pin: UnitMapPin) => void;
  onClosePopup?: () => void;
  onPickCoordinates: (coords: GeoCoordinates) => void;
  fitRequestKey: number;
  className?: string;
};

type BrandMapColors = {
  primary: string;
  success: string;
  navy: string;
  warning: string;
};

const DEFAULT_FALLBACK_CENTER: GeoCoordinates = {
  latitude: -15.6014,
  longitude: -56.0979,
};

const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

function readBrandColorsFromCss(): BrandMapColors {
  if (typeof window === "undefined") {
    return {
      primary: "rgb(25, 118, 210)",
      success: "rgb(0, 137, 123)",
      navy: "rgb(0, 51, 102)",
      warning: "rgb(217, 119, 6)",
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const readVar = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;

  return {
    primary: readVar("--primary", "rgb(25, 118, 210)"),
    success: readVar("--success", "rgb(0, 137, 123)"),
    navy: readVar("--navy", "rgb(0, 51, 102)"),
    warning: readVar("--warning", "rgb(217, 119, 6)"),
  };
}

export function UnitMapCanvas({
  pins,
  defaultCenter,
  focusAnchor,
  selectedPin = null,
  nearbyClientIds,
  radiusKm,
  proximityEnabled,
  pickLocationMode,
  presentationMode,
  privacyMode,
  basemap,
  onBasemapChange,
  onSelectPin,
  onClosePopup,
  onPickCoordinates,
  fitRequestKey,
  className,
}: UnitMapCanvasProps) {
  const mapRef = useRef<MapRef>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [zoom, setZoom] = useState(12);
  const [hoveredPinId, setHoveredPinId] = useState<string | null>(null);
  const [brandColors] = useState<BrandMapColors>(() => readBrandColorsFromCss());
  const [locatingUser, setLocatingUser] = useState(false);
  const lastFittedKeyRef = useRef<string>("");

  const initialViewState = useMemo(() => {
    if (focusAnchor && isValidCoordinatePair(focusAnchor.latitude, focusAnchor.longitude)) {
      return {
        latitude: focusAnchor.latitude,
        longitude: focusAnchor.longitude,
        zoom: 13,
      };
    }

    const firstPin = pins[0];
    if (firstPin && isValidCoordinatePair(firstPin.latitude, firstPin.longitude)) {
      return {
        latitude: firstPin.latitude!,
        longitude: firstPin.longitude!,
        zoom: 12,
      };
    }

    if (defaultCenter) {
      return {
        latitude: defaultCenter.latitude,
        longitude: defaultCenter.longitude,
        zoom: 12,
      };
    }

    return {
      latitude: DEFAULT_FALLBACK_CENTER.latitude,
      longitude: DEFAULT_FALLBACK_CENTER.longitude,
      zoom: 11,
    };
  }, [defaultCenter, focusAnchor, pins]);

  const activeBasemapStyle = useMemo(
    () => MAP_BASEMAP_STYLES.find((s) => s.id === basemap)?.styleUrl ?? MAP_BASEMAP_STYLES[0]!.styleUrl,
    [basemap],
  );

  // GeoJSON do círculo geodésico de proximidade
  const radiusCircleGeoJson = useMemo(() => {
    if (!focusAnchor || !proximityEnabled) return null;
    return createGeodesicCircleGeoJson(focusAnchor.longitude, focusAnchor.latitude, radiusKm, 72);
  }, [focusAnchor, proximityEnabled, radiusKm]);

  // GeoJSON de linhas sutis conectando o ponto focal aos clientes próximos dentro do raio
  const proximityLinesGeoJson = useMemo(() => {
    if (!focusAnchor || !proximityEnabled || nearbyClientIds.size === 0 || nearbyClientIds.size > 50) {
      return null;
    }
    const targets: Array<{ id: string; latitude: number; longitude: number }> = [];
    for (const pin of pins) {
      if (nearbyClientIds.has(pin.id) && pin.latitude !== null && pin.longitude !== null) {
        targets.push({ id: pin.id, latitude: pin.latitude, longitude: pin.longitude });
      }
    }
    if (targets.length === 0) return null;
    return createProximityLinesGeoJson(focusAnchor.longitude, focusAnchor.latitude, targets);
  }, [focusAnchor, proximityEnabled, nearbyClientIds, pins]);

  // Pinos protegidos de agrupamento (foco atual + clientes dentro do raio ativo)
  const pinnedIds = useMemo(() => {
    const ids = new Set<string>(nearbyClientIds);
    if (focusAnchor?.id) ids.add(focusAnchor.id);
    if (hoveredPinId) ids.add(hoveredPinId);
    return ids;
  }, [focusAnchor, hoveredPinId, nearbyClientIds]);

  const renderNodes = useMemo(
    () =>
      clusterMapPins(pins, zoom, {
        enabled: true,
        minPinsToCluster: 100,
        maxClusterZoom: 13.5,
        pinnedIds,
      }),
    [pins, zoom, pinnedIds],
  );

  const fitAllPins = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const coords: GeoCoordinates[] = [];
    for (const pin of pins) {
      if (isValidCoordinatePair(pin.latitude, pin.longitude)) {
        coords.push({ latitude: pin.latitude!, longitude: pin.longitude! });
      }
    }
    if (focusAnchor?.isCustomPoint) {
      coords.push({ latitude: focusAnchor.latitude, longitude: focusAnchor.longitude });
    }

    const bounds = computeBoundsForPoints(coords);
    if (!bounds) return;

    map.fitBounds(bounds, {
      padding: presentationMode
        ? { top: 96, bottom: 72, left: 380, right: 64 }
        : { top: 64, bottom: 64, left: 56, right: 56 },
      maxZoom: 15,
      duration: 750,
    });
  }, [focusAnchor, pins, presentationMode]);

  // Enquadra automaticamente ao focar um ponto com raio de proximidade
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapLoaded) return;

    if (focusAnchor && proximityEnabled) {
      const fitKey = `circle:${focusAnchor.latitude.toFixed(5)}:${focusAnchor.longitude.toFixed(5)}:${radiusKm}:${presentationMode ? "p" : "n"}`;
      if (lastFittedKeyRef.current === fitKey) return;
      lastFittedKeyRef.current = fitKey;

      const bounds = computeBoundsForCircle(focusAnchor.latitude, focusAnchor.longitude, radiusKm);
      map.fitBounds(bounds, {
        padding: presentationMode
          ? { top: 100, bottom: 72, left: 376, right: 56 }
          : { top: 76, bottom: 64, left: 56, right: 56 },
        maxZoom: 16,
        duration: 750,
      });
    } else if (focusAnchor && !proximityEnabled) {
      const fitKey = `point:${focusAnchor.latitude.toFixed(5)}:${focusAnchor.longitude.toFixed(5)}`;
      if (lastFittedKeyRef.current === fitKey) return;
      lastFittedKeyRef.current = fitKey;

      map.flyTo({
        center: [focusAnchor.longitude, focusAnchor.latitude],
        zoom: Math.max(zoom, 14),
        duration: 700,
      });
    }
  }, [focusAnchor, mapLoaded, presentationMode, proximityEnabled, radiusKm, zoom]);

  // Enquadra todos os pinos no carregamento inicial (quando não há foco) ou quando solicitado
  useEffect(() => {
    if (!mapLoaded) return;
    if (fitRequestKey > 0) {
      lastFittedKeyRef.current = "";
      fitAllPins();
    }
  }, [fitAllPins, fitRequestKey, mapLoaded]);

  useEffect(() => {
    if (!mapLoaded || focusAnchor || pins.length === 0) return;
    if (lastFittedKeyRef.current !== "") return;
    lastFittedKeyRef.current = "initial-fit";
    fitAllPins();
  }, [fitAllPins, focusAnchor, mapLoaded, pins.length]);

  const handleMapClick = useCallback(
    (event: MapMouseEvent) => {
      if (!pickLocationMode) return;
      onPickCoordinates({
        latitude: event.lngLat.lat,
        longitude: event.lngLat.lng,
      });
    },
    [onPickCoordinates, pickLocationMode],
  );

  const handleMoveEnd = useCallback((event: ViewStateChangeEvent) => {
    setZoom(event.viewState.zoom);
  }, []);

  const handleLocateMe = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingUser(false);
        onPickCoordinates({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      },
      () => {
        setLocatingUser(false);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }, [onPickCoordinates]);

  if (!mapboxToken) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-3 rounded-lg border bg-muted/20 p-8 text-center ${className ?? "h-[580px]"}`}
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-navy/10 text-navy">
          <MapPinOffIcon className="size-6" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-foreground">
            Token do Mapbox não configurado (<code>NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN</code>)
          </p>
          <p className="mx-auto max-w-md text-xs text-muted-foreground">
            Configure o token público do Mapbox para exibir o mapa interativo. Todos os{" "}
            <strong>{pins.length}</strong> registros geolocalizados e o cálculo de proximidade por
            raio continuam operando normalmente no painel ao lado.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative isolate overflow-hidden bg-muted/20 ${className ?? "h-[580px] w-full"} ${
        pickLocationMode ? "cursor-crosshair" : ""
      }`}
    >
      <Map
        ref={mapRef}
        mapboxAccessToken={mapboxToken}
        initialViewState={initialViewState}
        mapStyle={activeBasemapStyle}
        style={{ width: "100%", height: "100%" }}
        onLoad={() => setMapLoaded(true)}
        onClick={handleMapClick}
        onMoveEnd={handleMoveEnd}
        cursor={pickLocationMode ? "crosshair" : undefined}
      >
        <NavigationControl position="top-right" showCompass={false} />
        <ScaleControl position="bottom-right" unit="metric" />

        {/* Círculo geodésico de proximidade */}
        {mapLoaded && radiusCircleGeoJson ? (
          <Source id="proximity-radius-source" type="geojson" data={radiusCircleGeoJson}>
            <Layer
              id="proximity-radius-fill"
              type="fill"
              paint={{
                "fill-color": brandColors.primary,
                "fill-opacity": presentationMode ? 0.11 : 0.12,
              }}
            />
            <Layer
              id="proximity-radius-outline"
              type="line"
              paint={{
                "line-color": brandColors.primary,
                "line-width": 2.25,
                "line-opacity": 0.85,
                "line-dasharray": [3, 2],
              }}
            />
          </Source>
        ) : null}

        {/* Linhas sutis entre o lead/ponto em foco e os clientes ativos no raio */}
        {mapLoaded && proximityLinesGeoJson ? (
          <Source id="proximity-lines-source" type="geojson" data={proximityLinesGeoJson}>
            <Layer
              id="proximity-lines-layer"
              type="line"
              paint={{
                "line-color": brandColors.success,
                "line-width": 1.5,
                "line-opacity": 0.45,
                "line-dasharray": [2, 2],
              }}
            />
          </Source>
        ) : null}

        {/* Marcadores (pinos individuais e agrupamentos) */}
        {mapLoaded
          ? renderNodes.map((node) => {
              if (node.kind === "cluster") {
                const hasOnlyClients = node.leadCount === 0;
                const hasOnlyLeads = node.clientCount === 0;
                const clusterBg = hasOnlyLeads
                  ? "bg-warning text-primary-foreground"
                  : hasOnlyClients && node.contractCount > 0
                    ? "bg-success text-primary-foreground"
                    : "bg-navy text-primary-foreground";

                return (
                  <Marker
                    key={node.id}
                    latitude={node.latitude}
                    longitude={node.longitude}
                    anchor="center"
                    onClick={(ev) => {
                      ev.originalEvent.stopPropagation();
                      mapRef.current?.flyTo({
                        center: [node.longitude, node.latitude],
                        zoom: Math.min(16, zoom + 2.4),
                        duration: 550,
                      });
                    }}
                  >
                    <button
                      type="button"
                      title={`${node.count} registros agrupados (${node.clientCount} clientes, ${node.leadCount} leads) — clique para aproximar`}
                      className={`flex min-w-9 items-center justify-center gap-1 rounded-full border-2 border-card px-2.5 py-1 text-xs font-bold shadow-lg transition-transform hover:scale-110 ${clusterBg}`}
                    >
                      <span>{node.count}</span>
                      {node.clientCount > 0 && node.leadCount > 0 ? (
                        <span className="size-1.5 rounded-full bg-warning ring-1 ring-card" />
                      ) : null}
                    </button>
                  </Marker>
                );
              }

              const pin = node.pin;
              if (pin.latitude === null || pin.longitude === null) return null;

              const style = PIN_CATEGORY_STYLES[pin.category];
              const Icon = style.icon;
              const isFocused = focusAnchor?.id === pin.id;
              const isNearby = proximityEnabled && nearbyClientIds.has(pin.id);
              const isDimmed =
                Boolean(focusAnchor && proximityEnabled) &&
                !isFocused &&
                !isNearby &&
                pin.layer === "client";
              const isHovered = hoveredPinId === pin.id;
              const displayName =
                presentationMode && privacyMode && pin.layer === "client"
                  ? pin.neighborhood
                    ? `${PIN_CATEGORY_STYLES[pin.category].shortLabel} · ${pin.neighborhood}`
                    : PIN_CATEGORY_STYLES[pin.category].label
                  : pin.name;
              const isPopupOpen = selectedPin?.id === pin.id;

              return (
                <Marker
                  key={pin.id}
                  latitude={pin.latitude}
                  longitude={pin.longitude}
                  anchor="center"
                  style={{ zIndex: isFocused ? 40 : isHovered ? 30 : isNearby ? 20 : 10 }}
                  onClick={(ev) => {
                    ev.originalEvent.stopPropagation();
                    onSelectPin(pin);
                  }}
                >
                  <div
                    className="relative flex flex-col items-center"
                    onMouseEnter={() => setHoveredPinId(pin.id)}
                    onMouseLeave={() => setHoveredPinId((cur) => (cur === pin.id ? null : cur))}
                  >
                    {/* Etiqueta leve apenas no hover (quando clicado, abre o card rico em Popup) */}
                    {isHovered && !isPopupOpen ? (
                      <div className="pointer-events-none absolute -top-9 z-50 whitespace-nowrap rounded-md border border-border bg-card/95 px-2.5 py-1 text-[11px] font-semibold text-foreground shadow-md backdrop-blur-sm">
                        {displayName}
                      </div>
                    ) : null}

                    {/* Halo pulsante no registro focado */}
                    {isFocused ? (
                      <span
                        className="pointer-events-none absolute inset-0 -m-1.5 animate-ping rounded-full bg-primary/30"
                        aria-hidden="true"
                      />
                    ) : null}

                    <button
                      type="button"
                      aria-label={`${displayName} — ${style.label}`}
                      className={`relative flex items-center justify-center rounded-full border-2 border-card shadow-md transition-all ${style.pinClass} ${
                        isFocused
                          ? "size-10 scale-110 ring-4 ring-primary/30"
                          : isNearby
                            ? "size-8 ring-2 ring-success/60 hover:scale-110"
                            : isDimmed
                              ? "size-6 opacity-45 hover:scale-110 hover:opacity-100"
                              : "size-7 hover:scale-110"
                      }`}
                    >
                      <Icon
                        className={isFocused ? "size-4.5" : isNearby ? "size-4" : "size-3.5"}
                        aria-hidden="true"
                      />

                      {/* Indicador sutil quando um cliente ativo também possui negócio aberto no CRM */}
                      {pin.layer === "client" && pin.hasOpenOpportunity && !presentationMode ? (
                        <span
                          title="Cliente com oportunidade aberta no CRM"
                          className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-warning ring-2 ring-card"
                        />
                      ) : null}
                    </button>
                  </div>
                </Marker>
              );
            })
          : null}

        {/* Card rico ancorado no pino clicado */}
        {mapLoaded &&
        selectedPin &&
        isValidCoordinatePair(selectedPin.latitude, selectedPin.longitude) ? (
          (() => {
            const style = PIN_CATEGORY_STYLES[selectedPin.category];
            const Icon = style.icon;
            const hideClientIdentity =
              presentationMode && privacyMode && selectedPin.layer === "client";
            const popupTitle = hideClientIdentity
              ? selectedPin.neighborhood
                ? `Cliente · ${selectedPin.neighborhood}`
                : style.label
              : selectedPin.name;
            const locationShort = [
              selectedPin.neighborhood,
              selectedPin.city && selectedPin.state
                ? `${selectedPin.city}/${selectedPin.state}`
                : selectedPin.city,
            ]
              .filter(Boolean)
              .join(" · ");
            const tenureLabel =
              selectedPin.layer === "client"
                ? formatClientTenureLabel(selectedPin.clientSinceIso, {
                    isOnboarding: selectedPin.category === "client_onboarding",
                  })
                : null;
            const nps = classifyNpsScore(selectedPin.npsScore);
            const npsBadgeClass =
              nps?.zone === "promoter"
                ? "bg-success-soft text-success"
                : nps?.zone === "passive"
                  ? "bg-warning-soft text-warning"
                  : "bg-destructive/10 text-destructive";
            const popupDirectionsUrl = !presentationMode
              ? buildGoogleMapsDirectionsUrl({
                  latitude: selectedPin.latitude,
                  longitude: selectedPin.longitude,
                  addressLabel: selectedPin.addressLabel,
                })
              : null;

            return (
              <Popup
                key={`popup:${selectedPin.id}`}
                longitude={selectedPin.longitude!}
                latitude={selectedPin.latitude!}
                offset={24}
                closeButton={false}
                closeOnClick={false}
                maxWidth="316px"
                className="facila-map-popup z-50"
                onClose={() => onClosePopup?.()}
              >
                <div
                  className="w-[300px] overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-xl"
                  onClick={(ev) => ev.stopPropagation()}
                >
                  {/* Cabeçalho */}
                  <div className="flex items-start justify-between gap-2 border-b border-border/70 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full shadow-xs ${style.pinClass}`}
                        aria-hidden="true"
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold leading-snug text-navy">
                          {popupTitle}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${style.badgeClass}`}
                          >
                            {style.label}
                          </span>
                          {selectedPin.hasActiveContract && selectedPin.activeContractCount > 1 ? (
                            <span className="rounded-full bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success">
                              {selectedPin.activeContractCount} contratos
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    {onClosePopup ? (
                      <button
                        type="button"
                        onClick={onClosePopup}
                        className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        aria-label="Fechar detalhes do pino"
                        title="Fechar"
                      >
                        <XIcon className="size-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {/* Corpo */}
                  <div className="space-y-2 px-3.5 py-2.5 text-[11px]">
                    {/* Serviços / Contratos */}
                    {selectedPin.contractServices.length > 0 ? (
                      <div className="flex items-start gap-2">
                        <FileCheck2Icon
                          className="mt-0.5 size-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <div className="flex flex-wrap gap-1">
                          {selectedPin.contractServices.slice(0, 3).map((service) => (
                            <span
                              key={service}
                              className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground"
                            >
                              {service}
                            </span>
                          ))}
                          {selectedPin.contractServices.length > 3 ? (
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              +{selectedPin.contractServices.length - 3}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {/* Tempo de casa / implantação */}
                    {tenureLabel ? (
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <CalendarIcon className="size-3.5 shrink-0 text-navy/70" aria-hidden="true" />
                        <span className="font-medium text-foreground">{tenureLabel}</span>
                      </div>
                    ) : null}

                    {/* Localização */}
                    {locationShort || (!hideClientIdentity && selectedPin.addressLabel) ? (
                      <div className="flex items-start gap-2 text-muted-foreground">
                        <MapPinIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <div className="min-w-0 leading-snug">
                          {locationShort ? (
                            <p className="truncate font-medium text-foreground">{locationShort}</p>
                          ) : null}
                          {!hideClientIdentity && !presentationMode && selectedPin.street ? (
                            <p className="truncate text-[10px] text-muted-foreground">
                              {selectedPin.addressLabel}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {/* Alerta contextual quando sem contrato */}
                    {selectedPin.category === "client_no_contract" ? (
                      <div className="flex items-start gap-1.5 rounded-md border border-destructive/25 bg-destructive/5 px-2 py-1.5 text-[10px] text-destructive">
                        <AlertTriangleIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                        <span>
                          {selectedPin.hasSuspendedContract
                            ? "Contrato suspenso — sem contrato ativo vigente."
                            : selectedPin.hasDraftContract
                              ? "Apenas contrato em rascunho."
                              : "Cliente ativo sem contrato cadastrado."}
                        </span>
                      </div>
                    ) : null}

                    {/* Oportunidade aberta no CRM */}
                    {selectedPin.openOpportunityTitle && !presentationMode ? (
                      <div className="rounded-md border border-warning/30 bg-warning-soft/50 px-2 py-1.5 text-[10px]">
                        <p className="truncate font-semibold text-foreground">
                          {selectedPin.openOpportunityTitle}
                        </p>
                        {selectedPin.openOpportunityStageName ? (
                          <p className="text-muted-foreground">
                            Etapa: {selectedPin.openOpportunityStageName}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    {/* NPS do cliente (preparado para o módulo de Pesquisa NPS) */}
                    {selectedPin.layer === "client" ? (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/35 px-2.5 py-1.5">
                        <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                          <StarIcon
                            className={`size-3.5 ${nps ? "fill-warning text-warning" : "text-muted-foreground/70"}`}
                            aria-hidden="true"
                          />
                          NPS do cliente
                        </span>
                        {nps ? (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${npsBadgeClass}`}
                          >
                            {nps.formatted} · {nps.label}
                          </span>
                        ) : (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            Sem avaliação
                          </span>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {/* Ações rápidas no modo operacional */}
                  {!presentationMode ? (
                    <div className="flex items-center justify-between gap-2 border-t border-border/70 bg-muted/20 px-3.5 py-2 text-[11px]">
                      {selectedPin.clientId ? (
                        <Link
                          href={`/clients/${selectedPin.clientId}`}
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          Abrir cliente
                          <ExternalLinkIcon className="size-3" />
                        </Link>
                      ) : selectedPin.accountId ? (
                        <Link
                          href={`/crm/accounts/${selectedPin.accountId}`}
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          Ficha CRM
                          <ExternalLinkIcon className="size-3" />
                        </Link>
                      ) : (
                        <span />
                      )}

                      {popupDirectionsUrl ? (
                        <a
                          href={popupDirectionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-muted-foreground hover:text-navy"
                        >
                          <NavigationIcon className="size-3" />
                          Rota
                        </a>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </Popup>
            );
          })()
        ) : null}

        {/* Marcador de endereço simulado / ponto personalizado clicado no mapa */}
        {mapLoaded && focusAnchor?.isCustomPoint ? (
          <Marker
            latitude={focusAnchor.latitude}
            longitude={focusAnchor.longitude}
            anchor="center"
            style={{ zIndex: 45 }}
          >
            <div className="relative flex flex-col items-center">
              <div className="pointer-events-none absolute -top-9 whitespace-nowrap rounded-md border border-primary/30 bg-navy px-2.5 py-1 text-[11px] font-semibold text-primary-foreground shadow-md">
                {focusAnchor.label}
              </div>
              <span
                className="pointer-events-none absolute inset-0 -m-2 animate-ping rounded-full bg-primary/30"
                aria-hidden="true"
              />
              <div className="relative flex size-10 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground shadow-lg ring-4 ring-primary/25">
                <CrosshairIcon className="size-4.5" aria-hidden="true" />
              </div>
            </div>
          </Marker>
        ) : null}
      </Map>

      {/* Controles flutuantes inferiores (estilo de mapa, enquadrar, GPS) */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
        <div className="pointer-events-auto inline-flex rounded-md border border-border bg-card/95 p-0.5 text-[11px] shadow-sm backdrop-blur-sm">
          {MAP_BASEMAP_STYLES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onBasemapChange(item.id)}
              className={`rounded px-2 py-1 font-medium transition-colors ${
                basemap === item.id
                  ? "bg-navy text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={fitAllPins}
          title="Enquadrar todos os pinos visíveis"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-md border border-border bg-card/95 px-2.5 py-1.5 text-[11px] font-medium text-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-accent"
        >
          <MaximizeIcon className="size-3.5 text-navy" aria-hidden="true" />
          Enquadrar
        </button>

        <button
          type="button"
          onClick={handleLocateMe}
          disabled={locatingUser}
          title="Usar minha localização atual como ponto de referência"
          className="pointer-events-auto inline-flex items-center gap-1 rounded-md border border-border bg-card/95 px-2.5 py-1.5 text-[11px] font-medium text-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-accent disabled:opacity-60"
        >
          <LocateFixedIcon
            className={`size-3.5 text-primary ${locatingUser ? "animate-pulse" : ""}`}
            aria-hidden="true"
          />
          {locatingUser ? "Localizando..." : "Aqui"}
        </button>
      </div>
    </div>
  );
}
