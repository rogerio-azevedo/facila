"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Map, { Marker } from "react-map-gl/mapbox";
import "mapbox-gl/dist/mapbox-gl.css";
import {
  Building2Icon,
  CalendarIcon,
  ExternalLinkIcon,
  MapPinIcon,
  MapPinOffIcon,
  MessageCircleIcon,
  NavigationIcon,
  PresentationIcon,
  SparklesIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buildGoogleMapsDirectionsUrl, buildWhatsappUrl } from "@/lib/crm-helpers";
import type { CrmMapPin } from "@/server/crm/map-and-analytics";

type CrmMapViewProps = {
  pins: CrmMapPin[];
  missingCoords: CrmMapPin[];
};

const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

export function CrmMapView({ pins, missingCoords }: CrmMapViewProps) {
  const [layerFilter, setLayerFilter] = useState<"all" | "prospect" | "client">("all");
  const [onlyActiveContracts, setOnlyActiveContracts] = useState(false);
  const [onlyVisitsToday, setOnlyVisitsToday] = useState(false);
  const [onlyInactiveClients, setOnlyInactiveClients] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(pins[0]?.id ?? null);

  const filteredPins = useMemo(() => {
    return pins.filter((p) => {
      if (layerFilter !== "all" && p.layer !== layerFilter) return false;
      if (onlyActiveContracts && !p.hasActiveContract) return false;
      if (onlyVisitsToday && !p.hasVisitToday) return false;
      if (onlyInactiveClients && !p.isInactiveClient) return false;
      return true;
    });
  }, [pins, layerFilter, onlyActiveContracts, onlyVisitsToday, onlyInactiveClients]);

  const filteredMissing = useMemo(() => {
    return missingCoords.filter((p) => {
      if (layerFilter !== "all" && p.layer !== layerFilter) return false;
      if (onlyActiveContracts && !p.hasActiveContract) return false;
      if (onlyVisitsToday && !p.hasVisitToday) return false;
      if (onlyInactiveClients && !p.isInactiveClient) return false;
      return true;
    });
  }, [missingCoords, layerFilter, onlyActiveContracts, onlyVisitsToday, onlyInactiveClients]);

  const selectedPin = useMemo(
    () =>
      filteredPins.find((p) => p.id === selectedId) ??
      filteredMissing.find((p) => p.id === selectedId) ??
      filteredPins[0] ??
      null,
    [filteredPins, filteredMissing, selectedId],
  );

  const initialCenter = useMemo(() => {
    const first = filteredPins[0];
    if (first && first.latitude !== null && first.longitude !== null) {
      return { latitude: first.latitude, longitude: first.longitude, zoom: 11 };
    }
    return { latitude: -23.5505, longitude: -46.6333, zoom: 10 };
  }, [filteredPins]);

  const directionsUrl = selectedPin
    ? buildGoogleMapsDirectionsUrl({
        latitude: selectedPin.latitude,
        longitude: selectedPin.longitude,
        addressLabel: selectedPin.addressLabel,
      })
    : null;

  const whatsappUrl = selectedPin ? buildWhatsappUrl(selectedPin.phone) : null;

  return (
    <div className="space-y-4">
      {/* Filtros de Camadas */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3">
        <div className="inline-flex rounded-md border bg-muted/40 p-0.5 text-xs">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "prospect", label: "Prospects" },
              { id: "client", label: "Clientes Ativos" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setLayerFilter(item.id)}
              className={`rounded px-2.5 py-1 font-medium transition ${
                layerFilter === item.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs">
          <input
            type="checkbox"
            checked={onlyActiveContracts}
            onChange={(e) => setOnlyActiveContracts(e.target.checked)}
          />
          Com contrato ativo
        </label>

        <label className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs">
          <input
            type="checkbox"
            checked={onlyVisitsToday}
            onChange={(e) => setOnlyVisitsToday(e.target.checked)}
          />
          Visitas de hoje
        </label>

        <label className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs">
          <input
            type="checkbox"
            checked={onlyInactiveClients}
            onChange={(e) => setOnlyInactiveClients(e.target.checked)}
          />
          Clientes inativos (reativar)
        </label>

        <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-full bg-warning" aria-hidden="true" />
            Prospect
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-full bg-navy" aria-hidden="true" />
            Cliente ERP
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-full bg-primary" aria-hidden="true" />
            Negócio aberto
          </span>
          <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" asChild>
            <Link
              href={
                selectedPin
                  ? `/maps?focus=${encodeURIComponent(selectedPin.id)}`
                  : "/maps"
              }
            >
              <PresentationIcon className="size-3.5" aria-hidden="true" />
              Mapa completo &amp; apresentação
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Mapa Interativo */}
        <div className="lg:col-span-2 overflow-hidden rounded-lg border bg-card">
          {!mapboxToken ? (
            <div className="flex h-[440px] flex-col items-center justify-center gap-2 bg-muted/20 p-6 text-center">
              <MapPinOffIcon className="size-8 text-muted-foreground" />
              <p className="text-sm font-semibold text-foreground">
                Mapa visual aguardando token Mapbox
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                Configure <code>NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN</code> para renderizar o mapa
                interativo. Todas as contas e clientes filtrados continuam disponíveis na lista ao
                lado.
              </p>
            </div>
          ) : (
            <div className="h-[440px] w-full">
              <Map
                mapboxAccessToken={mapboxToken}
                initialViewState={initialCenter}
                mapStyle="mapbox://styles/mapbox/streets-v12"
                style={{ width: "100%", height: "100%" }}
              >
                {filteredPins.map((pin) => {
                  if (pin.latitude === null || pin.longitude === null) return null;
                  const isSelected = selectedPin?.id === pin.id;
                  const pinColor = pin.hasOpenOpportunity
                    ? "bg-primary text-primary-foreground"
                    : pin.layer === "prospect"
                      ? "bg-warning text-primary-foreground"
                      : "bg-navy text-primary-foreground";

                  return (
                    <Marker
                      key={pin.id}
                      latitude={pin.latitude}
                      longitude={pin.longitude}
                      anchor="bottom"
                      onClick={(ev) => {
                        ev.originalEvent.stopPropagation();
                        setSelectedId(pin.id);
                      }}
                    >
                      <button
                        type="button"
                        title={`${pin.name} (${pin.layer === "prospect" ? "Prospect" : "Cliente"})`}
                        className={`flex items-center justify-center rounded-full border-2 border-card shadow-md transition ${pinColor} ${
                          isSelected ? "size-9 scale-110 ring-2 ring-primary" : "size-7 hover:scale-105"
                        }`}
                      >
                        {pin.layer === "prospect" ? (
                          <SparklesIcon className="size-3.5" />
                        ) : (
                          <Building2Icon className="size-3.5" />
                        )}
                      </button>
                    </Marker>
                  );
                })}
              </Map>
            </div>
          )}
        </div>

        {/* Ficha rápida + Lista sem coordenadas */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Ficha rápida no mapa</CardTitle>
            </CardHeader>
            <CardContent>
              {selectedPin ? (
                <div className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{selectedPin.name}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            selectedPin.layer === "prospect"
                              ? "bg-warning-soft text-warning"
                              : "bg-navy/10 text-navy"
                          }`}
                        >
                          {selectedPin.layer === "prospect" ? "Prospect" : "Cliente ERP"}
                        </span>
                        {selectedPin.hasActiveContract ? (
                          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold text-success">
                            Contrato ativo
                          </span>
                        ) : null}
                        {selectedPin.hasVisitToday ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-primary">
                            <CalendarIcon className="size-2.5" />
                            Visita hoje
                          </span>
                        ) : null}
                        {selectedPin.isInactiveClient ? (
                          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                            Inativo (reativar)
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <p className="flex items-start gap-1.5 text-muted-foreground">
                    <MapPinIcon className="mt-0.5 size-3.5 shrink-0" />
                    <span>
                      {selectedPin.addressLabel}{" "}
                      <span className="opacity-70">
                        ({selectedPin.addressSource === "visit" ? "endereço visita" : "cadastro ERP"})
                      </span>
                    </span>
                  </p>

                  {selectedPin.openOpportunityTitle ? (
                    <div className="rounded-md border border-primary/20 bg-accent/40 p-2">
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
                          Rotas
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
                        <Link href={`/crm/accounts/${selectedPin.accountId}`}>Ficha comercial</Link>
                      </Button>
                    ) : selectedPin.clientId ? (
                      <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" asChild>
                        <Link href={`/clients/${selectedPin.clientId}`}>
                          Cliente ERP
                          <ExternalLinkIcon className="size-3" />
                        </Link>
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Selecione um pino no mapa ou um item da lista abaixo para ver os detalhes.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">
                Localização pendente ({filteredMissing.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="max-h-56 overflow-y-auto space-y-2">
              {filteredMissing.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Todos os registros filtrados possuem coordenadas no mapa.
                </p>
              ) : (
                filteredMissing.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {item.addressLabel}
                      </p>
                    </div>
                    {item.accountId ? (
                      <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" asChild>
                        <Link href={`/crm/accounts/${item.accountId}`}>Ajustar</Link>
                      </Button>
                    ) : item.clientId ? (
                      <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-xs" asChild>
                        <Link href={`/clients/${item.clientId}`}>Abrir</Link>
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
