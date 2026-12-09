import type {
  ServiceOrderBillingMode,
  ServiceOrderCategory,
  ServiceOrderPriority,
  ServiceOrderSegmentPack,
  ServiceOrderStatus,
} from "@facila/shared";

import type { ChecklistTemplateItemSchema } from "@/server/db/schema/checklist-templates";

export const serviceOrderStatusLabels: Record<ServiceOrderStatus, string> = {
  open: "Triagem",
  quote_pending: "Orçamento",
  scheduled: "Agendada",
  en_route: "A Caminho",
  in_progress: "Em Execução",
  awaiting_parts: "Aguard. Peça",
  awaiting_approval: "Aguard. Aprovação",
  completed: "Concluída",
  invoiced: "Faturada",
  canceled: "Cancelada",
};

export const serviceOrderStatusBadgeClasses: Record<ServiceOrderStatus, string> = {
  open: "bg-muted text-foreground",
  quote_pending: "bg-warning-soft text-warning",
  scheduled: "bg-sky/50 text-navy",
  en_route: "bg-primary/15 text-primary",
  in_progress: "bg-primary text-primary-foreground",
  awaiting_parts: "bg-warning-soft text-warning",
  awaiting_approval: "bg-warning-soft text-warning",
  completed: "bg-success-soft text-success",
  invoiced: "bg-navy text-primary-foreground",
  canceled: "bg-destructive/10 text-destructive",
};

export const serviceOrderPriorityLabels: Record<ServiceOrderPriority, string> = {
  low: "Baixa",
  normal: "Normal",
  high: "Alta",
  urgent: "Urgente",
};

export const serviceOrderPriorityClasses: Record<ServiceOrderPriority, string> = {
  low: "bg-muted text-muted-foreground",
  normal: "bg-secondary text-secondary-foreground",
  high: "bg-warning-soft text-warning",
  urgent: "bg-destructive/15 text-destructive",
};

export const serviceOrderCategoryLabels: Record<ServiceOrderCategory, string> = {
  installation: "Instalação",
  preventive: "Preventiva",
  corrective: "Corretiva",
  removal: "Retirada",
  inspection: "Vistoria",
  quote: "Orçamento",
};

export const serviceOrderBillingModeLabels: Record<ServiceOrderBillingMode, string> = {
  included_in_contract: "Coberto por contrato",
  comodato: "Comodato",
  warranty: "Garantia / RMA",
  billable_now: "Faturável avulso",
  billable_next_cycle: "Próxima fatura do contrato",
};

export type SlaState = "none" | "completed" | "ok" | "warning" | "breached";

export function computeSlaState(
  dueAt: Date | string | null | undefined,
  status: ServiceOrderStatus,
  now: Date = new Date(),
): SlaState {
  if (!dueAt) return "none";
  if (status === "completed" || status === "invoiced" || status === "canceled") {
    return "completed";
  }
  const due = typeof dueAt === "string" ? new Date(dueAt) : dueAt;
  const remainingMs = due.getTime() - now.getTime();
  if (remainingMs < 0) return "breached";
  if (remainingMs <= 2 * 60 * 60 * 1000) return "warning";
  return "ok";
}

export function formatServiceOrderCode(orderNumber: number): string {
  return `OS-${String(orderNumber).padStart(4, "0")}`;
}

export function buildWhatsAppShareUrl(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  const normalized =
    digits.length === 10 || digits.length === 11
      ? `55${digits}`
      : digits.length >= 12
        ? digits
        : "";
  const encoded = encodeURIComponent(text);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsAppStatusMessage(params: {
  clientName: string;
  companyName: string;
  code: string;
  title: string;
  status: ServiceOrderStatus;
  technicianName?: string | null;
  publicUrl: string;
}): string {
  const greeting = `Olá, ${params.clientName}!`;
  if (params.status === "quote_pending" || params.status === "awaiting_approval") {
    return `${greeting}\n\nEnviamos o orçamento da *${params.code}* (${params.title}) pela *${params.companyName}*.\n\nVocê pode conferir os detalhes e aprovar em 1 clique pelo link:\n${params.publicUrl}`;
  }
  if (params.status === "en_route") {
    const tech = params.technicianName ? `*${params.technicianName}*` : "nosso técnico";
    return `${greeting}\n\n${tech} da *${params.companyName}* está a caminho para atender a *${params.code}* (${params.title}).\n\nAcompanhe o atendimento e identificação do técnico:\n${params.publicUrl}`;
  }
  if (params.status === "completed" || params.status === "invoiced") {
    return `${greeting}\n\nO atendimento da *${params.code}* (${params.title}) pela *${params.companyName}* foi concluído!\n\nConfira o laudo completo com fotos e avalie nosso serviço:\n${params.publicUrl}`;
  }
  return `${greeting}\n\nSua Ordem de Serviço *${params.code}* (${params.title}) está registrada na *${params.companyName}*.\n\nAcompanhe tudo em tempo real sem precisar fazer login:\n${params.publicUrl}`;
}

export type SegmentPackDefinition = {
  key: ServiceOrderSegmentPack;
  title: string;
  subtitle: string;
  checklists: Array<{
    name: string;
    description: string;
    items: ChecklistTemplateItemSchema[];
  }>;
  types: Array<{
    name: string;
    color: "primary" | "navy" | "success" | "warning" | "destructive";
    category: ServiceOrderCategory;
    defaultSlaResponseHours: number;
    defaultSlaResolutionHours: number;
    defaultDurationMinutes: number;
    defaultBillingMode: ServiceOrderBillingMode;
    requiresQuoteApproval: boolean;
    checklistIndex?: number;
  }>;
};

export const SEGMENT_PACK_DEFINITIONS: SegmentPackDefinition[] = [
  {
    key: "security_monitoring",
    title: "Segurança Eletrônica & Monitoramento",
    subtitle:
      "Alarme, CFTV, cercas elétricas, controle de acesso, comodato e SLA rigoroso de central.",
    checklists: [
      {
        name: "Checklist — Instalação Alarme / CFTV",
        description: "Validação técnica de pontos, comunicação com central e fotos de acabamento.",
        items: [
          {
            id: "sec-inst-1",
            label: "Central / DVR energizado com fonte estabilizada e bateria 12V instalada",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true, requireNote: true },
          },
          {
            id: "sec-inst-2",
            label: "Teste de comunicação IP / GPRS confirmado com a central de monitoramento",
            type: "ok_fail",
            required: true,
            onFail: { requireNote: true },
          },
          {
            id: "sec-inst-3",
            label: "Todas as zonas, sensores e câmeras testados em disparo real",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true, requireNote: true },
          },
          {
            id: "sec-inst-4",
            label: "Seriais dos equipamentos conferidos e vinculados ao contrato/comodato",
            type: "ok_fail",
            required: true,
          },
          {
            id: "sec-inst-5",
            label: "Treinamento básico de arme/desarme e app realizado com o responsável",
            type: "ok_fail",
            required: true,
          },
        ],
      },
      {
        name: "Checklist — Preventiva & Saúde do Sistema",
        description: "Inspeção periódica para reduzir disparos falsos e quedas de comunicação.",
        items: [
          {
            id: "sec-prev-1",
            label: "Medição de tensão da bateria (mín. 12,4V sob carga)",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true, requireNote: true, suggestFollowUp: true },
          },
          {
            id: "sec-prev-2",
            label: "Limpeza de lentes, foco e infravermelho das câmeras CFTV",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true },
          },
          {
            id: "sec-prev-3",
            label: "Status do HD / gravação contínua verificado (sem erro S.M.A.R.T.)",
            type: "ok_fail",
            required: true,
            onFail: { requireNote: true, suggestFollowUp: true },
          },
          {
            id: "sec-prev-4",
            label: "Teste de pânico, sirene e comunicação backup (GPRS/Chip)",
            type: "ok_fail",
            required: true,
          },
        ],
      },
      {
        name: "Checklist — Retirada de Comodato",
        description: "Conferência de equipamentos recolhidos em cancelamento ou substituição.",
        items: [
          {
            id: "sec-rem-1",
            label: "Todos os equipamentos listados no contrato foram recolhidos e conferidos",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true, requireNote: true },
          },
          {
            id: "sec-rem-2",
            label: "Estado físico dos equipamentos registrado com fotos",
            type: "ok_fail",
            required: true,
          },
          {
            id: "sec-rem-3",
            label: "Termo de recolhimento assinado pelo responsável no local",
            type: "ok_fail",
            required: true,
          },
        ],
      },
    ],
    types: [
      {
        name: "Corretiva Urgente (Central / CFTV)",
        color: "destructive",
        category: "corrective",
        defaultSlaResponseHours: 2,
        defaultSlaResolutionHours: 6,
        defaultDurationMinutes: 90,
        defaultBillingMode: "included_in_contract",
        requiresQuoteApproval: false,
        checklistIndex: 1,
      },
      {
        name: "Instalação de Sistema",
        color: "primary",
        category: "installation",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 72,
        defaultDurationMinutes: 240,
        defaultBillingMode: "comodato",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
      {
        name: "Preventiva de Monitoramento",
        color: "success",
        category: "preventive",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 48,
        defaultDurationMinutes: 60,
        defaultBillingMode: "included_in_contract",
        requiresQuoteApproval: false,
        checklistIndex: 1,
      },
      {
        name: "Retirada de Comodato",
        color: "warning",
        category: "removal",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 72,
        defaultDurationMinutes: 90,
        defaultBillingMode: "comodato",
        requiresQuoteApproval: false,
        checklistIndex: 2,
      },
      {
        name: "Vistoria & Orçamento",
        color: "navy",
        category: "quote",
        defaultSlaResponseHours: 12,
        defaultSlaResolutionHours: 48,
        defaultDurationMinutes: 60,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: true,
      },
    ],
  },
  {
    key: "hvac",
    title: "Climatização & Refrigeração (HVAC / PMOC)",
    subtitle: "PMOC mensal, higienização, carga de gás, instalações Split/VRF e laudos fotográficos.",
    checklists: [
      {
        name: "Checklist — Manutenção PMOC",
        description: "Inspeção padrão de qualidade do ar, drenagem e amperagem.",
        items: [
          {
            id: "hvac-1",
            label: "Limpeza de filtros, serpentina evaporadora e bandeja de dreno",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true },
          },
          {
            id: "hvac-2",
            label: "Verificação de pressão do gás refrigerante e isolamento térmico",
            type: "ok_fail",
            required: true,
            onFail: { requireNote: true, suggestFollowUp: true },
          },
          {
            id: "hvac-3",
            label: "Corrente elétrica e temperatura de insuflamento dentro da faixa",
            type: "ok_fail",
            required: true,
          },
        ],
      },
    ],
    types: [
      {
        name: "Preventiva PMOC",
        color: "success",
        category: "preventive",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 72,
        defaultDurationMinutes: 60,
        defaultBillingMode: "included_in_contract",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
      {
        name: "Corretiva Climatização",
        color: "destructive",
        category: "corrective",
        defaultSlaResponseHours: 4,
        defaultSlaResolutionHours: 24,
        defaultDurationMinutes: 90,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: true,
        checklistIndex: 0,
      },
      {
        name: "Instalação de Equipamento",
        color: "primary",
        category: "installation",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 96,
        defaultDurationMinutes: 180,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: true,
      },
    ],
  },
  {
    key: "solar",
    title: "Energia Solar Fotovoltaica",
    subtitle: "Vistoria de telhado, instalação de módulos/inversores e limpeza/manutenção de usinas.",
    checklists: [
      {
        name: "Checklist — Comissionamento Solar",
        description: "Conferência elétrica CC/CA, string box, aterramento e monitoramento Wi-Fi.",
        items: [
          {
            id: "sol-1",
            label: "Tensão CC das strings e polaridade conferidas antes da energização",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true, requireNote: true },
          },
          {
            id: "sol-2",
            label: "DPS, disjuntores e aterramento da estrutura verificados",
            type: "ok_fail",
            required: true,
          },
          {
            id: "sol-3",
            label: "Inversor online no portal de monitoramento e geração confirmada",
            type: "ok_fail",
            required: true,
          },
        ],
      },
    ],
    types: [
      {
        name: "Vistoria Técnica Solar",
        color: "navy",
        category: "inspection",
        defaultSlaResponseHours: 12,
        defaultSlaResolutionHours: 48,
        defaultDurationMinutes: 60,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: true,
      },
      {
        name: "Instalação Fotovoltaica",
        color: "primary",
        category: "installation",
        defaultSlaResponseHours: 48,
        defaultSlaResolutionHours: 168,
        defaultDurationMinutes: 480,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
      {
        name: "Manutenção / Limpeza de Usina",
        color: "success",
        category: "preventive",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 72,
        defaultDurationMinutes: 120,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
    ],
  },
  {
    key: "it_msp",
    title: "TI, Redes & Suporte MSP",
    subtitle: "Chamados N2, manutenção de servidores/racks, redes Wi-Fi corporativas e backup.",
    checklists: [
      {
        name: "Checklist — Atendimento Técnico TI",
        description: "Diagnóstico de rede, backup e validação final com o usuário.",
        items: [
          {
            id: "it-1",
            label: "Conectividade LAN/WAN e estabilidade de link testadas",
            type: "ok_fail",
            required: true,
          },
          {
            id: "it-2",
            label: "Integridade de backup / nobreak conferida no rack",
            type: "ok_fail",
            required: true,
            onFail: { requireNote: true, suggestFollowUp: true },
          },
          {
            id: "it-3",
            label: "Ambiente testado e aprovado junto ao usuário solicitante",
            type: "ok_fail",
            required: true,
          },
        ],
      },
    ],
    types: [
      {
        name: "Suporte Corretivo N2",
        color: "destructive",
        category: "corrective",
        defaultSlaResponseHours: 2,
        defaultSlaResolutionHours: 8,
        defaultDurationMinutes: 60,
        defaultBillingMode: "included_in_contract",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
      {
        name: "Implantação / Projeto TI",
        color: "primary",
        category: "installation",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 72,
        defaultDurationMinutes: 180,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: true,
        checklistIndex: 0,
      },
    ],
  },
  {
    key: "general",
    title: "Prestação de Serviços Geral",
    subtitle: "Fluxo limpo e versátil para manutenção predial, assistência técnica e serviços avulsos.",
    checklists: [
      {
        name: "Checklist — Padrão de Atendimento",
        description: "Conferência de segurança, execução e limpeza do local.",
        items: [
          {
            id: "gen-1",
            label: "Diagnóstico técnico concluído e alinhado com o cliente",
            type: "ok_fail",
            required: true,
          },
          {
            id: "gen-2",
            label: "Testes de funcionamento realizados após o reparo",
            type: "ok_fail",
            required: true,
            onFail: { requirePhoto: true, requireNote: true },
          },
          {
            id: "gen-3",
            label: "Local organizado e evidências fotográficas anexadas",
            type: "ok_fail",
            required: true,
          },
        ],
      },
    ],
    types: [
      {
        name: "Orçamento / Visita Técnica",
        color: "navy",
        category: "quote",
        defaultSlaResponseHours: 12,
        defaultSlaResolutionHours: 48,
        defaultDurationMinutes: 60,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: true,
      },
      {
        name: "Atendimento Corretivo",
        color: "primary",
        category: "corrective",
        defaultSlaResponseHours: 4,
        defaultSlaResolutionHours: 24,
        defaultDurationMinutes: 90,
        defaultBillingMode: "billable_now",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
      {
        name: "Manutenção Preventiva",
        color: "success",
        category: "preventive",
        defaultSlaResponseHours: 24,
        defaultSlaResolutionHours: 72,
        defaultDurationMinutes: 60,
        defaultBillingMode: "included_in_contract",
        requiresQuoteApproval: false,
        checklistIndex: 0,
      },
    ],
  },
];
