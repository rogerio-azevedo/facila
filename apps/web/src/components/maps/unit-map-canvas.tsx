"use client";

import "mapbox-gl/dist/mapbox-gl.css";

import {
  CrosshairIcon,
  LocateFixedIcon,
  MapPinOffIcon,
  MaximizeIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Map, {
  Layer,
  Marker,
  NavigationControl,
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
import {
  clusterMapPins,
  computeBoundsForCircle,
  computeBoundsForPoints,
  createGeodesicCircleGeoJson,
  createProximityLinesGeoJson,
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
  nearbyClientIds: ReadonlySet<string>;
  radiusKm: number;
  proximityEnabled: boolean;
  pickLocationMode: boolean;
  presentationMode: boolean;
  privacyMode: boolean;
  basemap: MapBasemapStyleId;
  onBasemapChange: (style: MapBasemapStyleId) => void;
  onSelectPin: (pin: UnitMapPin) => void;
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
  nearbyClientIds,
  radiusKm,
  proximityEnabled,
  pickLocationMode,
  presentationMode,
  privacyMode,
  basemap,
  onBasemapChange,
  onSelectPin,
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
      className={`relative overflow-hidden bg-muted/20 ${className ?? "h-[580px] w-full"} ${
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
                  ? pin.hasActiveContract
                    ? "Cliente com contrato ativo"
                    : "Cliente ativo"
                  : pin.name;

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
                    {/* Etiqueta flutuante no foco ou hover */}
                    {isFocused || isHovered ? (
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
