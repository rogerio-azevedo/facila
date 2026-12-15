import {
  AlertTriangleIcon,
  ClockIcon,
  RocketIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TargetIcon,
  type LucideIcon,
} from "lucide-react";

import type { UnitMapPinCategory } from "@/lib/geo-helpers";

export type MapBasemapStyleId = "streets" | "light" | "satellite";

export const MAP_BASEMAP_STYLES: ReadonlyArray<{
  id: MapBasemapStyleId;
  label: string;
  styleUrl: string;
}> = [
  {
    id: "streets",
    label: "Ruas",
    styleUrl: "mapbox://styles/mapbox/streets-v12",
  },
  {
    id: "light",
    label: "Claro",
    styleUrl: "mapbox://styles/mapbox/light-v11",
  },
  {
    id: "satellite",
    label: "Satélite",
    styleUrl: "mapbox://styles/mapbox/satellite-streets-v12",
  },
] as const;

export type PinCategoryStyle = {
  label: string;
  shortLabel: string;
  description: string;
  pinClass: string;
  badgeClass: string;
  dotClass: string;
  icon: LucideIcon;
};

/**
 * Taxonomia visual única para o mapa da unidade.
 * Todas as cores utilizam exclusivamente tokens semânticos de `globals.css`.
 */
export const PIN_CATEGORY_STYLES: Record<UnitMapPinCategory, PinCategoryStyle> = {
  client_contract: {
    label: "Cliente c/ Contrato",
    shortLabel: "Contrato ativo",
    description: "Cliente operando com contrato recorrente ativo",
    pinClass: "bg-success text-primary-foreground",
    badgeClass: "bg-success-soft text-success",
    dotClass: "bg-success",
    icon: ShieldCheckIcon,
  },
  client_onboarding: {
    label: "Em implantação",
    shortLabel: "Em implantação",
    description: "Contrato ganho ou assinado aguardando ativação operacional",
    pinClass: "bg-primary text-primary-foreground",
    badgeClass: "bg-primary/10 text-primary",
    dotClass: "bg-primary",
    icon: RocketIcon,
  },
  lead_negotiation: {
    label: "Em negociação",
    shortLabel: "Em negociação",
    description: "Lead com negócio aberto no CRM ou contrato aguardando assinatura",
    pinClass: "bg-warning text-primary-foreground",
    badgeClass: "bg-warning-soft text-warning",
    dotClass: "bg-warning",
    icon: TargetIcon,
  },
  lead_prospect: {
    label: "Lead / Prospect",
    shortLabel: "Prospect CRM",
    description: "Lead do CRM em prospecção inicial",
    pinClass: "bg-chart-3 text-primary-foreground",
    badgeClass: "bg-chart-3/12 text-chart-3",
    dotClass: "bg-chart-3",
    icon: SparklesIcon,
  },
  client_no_contract: {
    label: "Sem contrato",
    shortLabel: "Sem contrato",
    description: "Alerta: cliente na base sem contrato ativo (sem contrato, rascunho ou suspenso)",
    pinClass: "bg-destructive text-primary-foreground",
    badgeClass: "bg-destructive/10 text-destructive",
    dotClass: "bg-destructive",
    icon: AlertTriangleIcon,
  },
  client_inactive: {
    label: "Cliente Inativo",
    shortLabel: "Inativo",
    description: "Sem contrato vigente nem movimentação recente",
    pinClass: "bg-muted-foreground text-primary-foreground",
    badgeClass: "bg-muted text-muted-foreground",
    dotClass: "bg-muted-foreground",
    icon: ClockIcon,
  },
};

export const PIN_CATEGORY_ORDER: readonly UnitMapPinCategory[] = [
  "client_contract",
  "client_onboarding",
  "lead_negotiation",
  "lead_prospect",
  "client_no_contract",
  "client_inactive",
] as const;
