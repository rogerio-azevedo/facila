"use client";

import "mapbox-gl/dist/mapbox-gl.css";
import type { ServiceOrderPriority, ServiceOrderStatus } from "@facila/shared";
import { ExternalLinkIcon, MapPinIcon, NavigationIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import Map, { Marker, NavigationControl } from "react-map-gl/mapbox";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  serviceOrderPriorityLabels,
  serviceOrderStatusBadgeClasses,
  serviceOrderStatusLabels,
} from "@/lib/service-orders-helpers";

export type MapOrderPin = {
  id: string;
  code: string;
  title: string;
  status: ServiceOrderStatus;
  priority: ServiceOrderPriority;
  clientName: string;
  technicianName: string | null;
  cityLabel: string | null;
  latitude: number | null;
  longitude: number | null;
};

type ServiceOrdersMapProps = {
  orders: MapOrderPin[];
};

const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

export function ServiceOrdersMap({ orders }: ServiceOrdersMapProps) {
  const geoOrders = useMemo(
    () => orders.filter((o) => o.latitude !== null && o.longitude !== null),
    [orders],
  );
  const [selectedId, setSelectedId] = useState<string | null>(geoOrders[0]?.id ?? null);

  const selected = useMemo(
    () => geoOrders.find((o) => o.id === selectedId) ?? geoOrders[0] ?? null,
    [geoOrders, selectedId],
  );

  const initialCenter = useMemo(() => {
    if (geoOrders.length === 0) {
      return { latitude: -15.6014, longitude: -56.0979, zoom: 11 };
    }
    const lat = geoOrders.reduce((acc, o) => acc + (o.latitude ?? 0), 0) / geoOrders.length;
    const lng = geoOrders.reduce((acc, o) => acc + (o.longitude ?? 0), 0) / geoOrders.length;
    return { latitude: lat, longitude: lng, zoom: 12 };
  }, [geoOrders]);

  if (!mapboxToken) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-2 py-14 text-center">
          <MapPinIcon className="h-9 w-9 text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">
            Token do Mapbox não configurado (`NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN`)
          </p>
          <p className="max-w-md text-xs text-muted-foreground">
            {geoOrders.length} de {orders.length} OS já possuem coordenadas geolocalizadas prontas para exibição no mapa.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <div className="overflow-hidden rounded-lg border bg-card lg:col-span-8">
        <div className="h-[540px] w-full">
          <Map
            mapboxAccessToken={mapboxToken}
            initialViewState={initialCenter}
            mapStyle="mapbox://styles/mapbox/streets-v12"
          >
            <NavigationControl position="top-right" />
            {geoOrders.map((order) => {
              const isSelected = selected?.id === order.id;
              const pinBg =
                order.priority === "urgent"
                  ? "bg-destructive"
                  : order.status === "in_progress" || order.status === "en_route"
                    ? "bg-primary"
                    : "bg-navy";

              return (
                <Marker
                  key={order.id}
                  latitude={order.latitude!}
                  longitude={order.longitude!}
                  anchor="bottom"
                  onClick={(e) => {
                    e.originalEvent.stopPropagation();
                    setSelectedId(order.id);
                  }}
                >
                  <button
                    type="button"
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-primary-foreground shadow-md transition-transform ${pinBg} ${
                      isSelected ? "scale-110 ring-2 ring-sky" : "hover:scale-105"
                    }`}
                  >
                    <MapPinIcon className="h-3 w-3" />
                    {order.code}
                  </button>
                </Marker>
              );
            })}
          </Map>
        </div>
      </div>

      <div className="space-y-3 lg:col-span-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Cobertura Geográfica
            </p>
            <p className="mt-1 text-sm text-foreground">
              <strong>{geoOrders.length}</strong> de <strong>{orders.length}</strong> OS no mapa com endereço geolocalizado.
            </p>
          </CardContent>
        </Card>

        {selected ? (
          <Card className="border-primary/40">
            <CardContent className="space-y-3 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-navy">{selected.code}</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${serviceOrderStatusBadgeClasses[selected.status]}`}
                >
                  {serviceOrderStatusLabels[selected.status]}
                </span>
              </div>
              <div>
                <p className="font-semibold text-foreground">{selected.title}</p>
                <p className="text-sm text-muted-foreground">{selected.clientName}</p>
              </div>
              <div className="space-y-1 text-xs text-muted-foreground">
                <p>Prioridade: {serviceOrderPriorityLabels[selected.priority]}</p>
                <p>Técnico: {selected.technicianName ?? "Não atribuído"}</p>
                {selected.cityLabel ? <p>Local: {selected.cityLabel}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button size="sm" asChild className="flex-1 gap-1.5">
                  <Link href={`/service-orders/${selected.id}`}>
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                    Abrir OS
                  </Link>
                </Button>
                <Button size="sm" variant="outline" asChild className="gap-1.5">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${selected.latitude},${selected.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <NavigationIcon className="h-3.5 w-3.5" />
                    Rota
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-6 text-center text-sm text-muted-foreground">
              Cadastre endereços com coordenadas nos clientes para visualizar as OS no mapa operacional.
            </CardContent>
          </Card>
        )}

        <div className="max-h-[260px] space-y-2 overflow-y-auto pr-1">
          {geoOrders.map((order) => (
            <button
              key={order.id}
              type="button"
              onClick={() => setSelectedId(order.id)}
              className={`w-full rounded-lg border p-2.5 text-left text-xs transition-colors ${
                selected?.id === order.id
                  ? "border-primary bg-sky/20"
                  : "border-border bg-card hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-navy">{order.code}</span>
                <span className="text-muted-foreground">{order.technicianName ?? "Sem técnico"}</span>
              </div>
              <p className="mt-0.5 truncate font-medium text-foreground">{order.title}</p>
              <p className="truncate text-muted-foreground">{order.clientName}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
