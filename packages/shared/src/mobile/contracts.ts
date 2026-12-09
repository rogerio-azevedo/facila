import type { CompanyRole } from "../enums/company-roles";
import type {
  ServiceOrderBillingMode,
  ServiceOrderItemApprovalStatus,
  ServiceOrderPriority,
  ServiceOrderStatus,
} from "../service-orders/state-machine";

export type MobilePlatform = "ios" | "android" | "web";

export type MobileAuthUser = {
  id: string;
  name: string | null;
  email: string;
};

export type MobileCompanyOption = {
  id: string;
  name: string;
  slug: string;
  role: CompanyRole;
};

export type MobileAuthResponse = {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: MobileAuthUser;
  company: MobileCompanyOption;
  companies: MobileCompanyOption[];
};

export type MobileChecklistItemDto = {
  id: string;
  label: string;
  type: "ok_fail" | "text" | "number" | "photo" | "select";
  required: boolean;
  onFail?: {
    requirePhoto?: boolean;
    requireNote?: boolean;
  };
  status: "pending" | "ok" | "fail" | "na";
  value?: string | number | null;
  note?: string | null;
  answeredAt?: string | null;
};

export type MobileChecklistDto = {
  id: string;
  title: string;
  items: MobileChecklistItemDto[];
  completedCount: number;
  totalCount: number;
  hasNonConformity: boolean;
  updatedAt: string;
};

export type MobileOrderItemDto = {
  id: string;
  itemKind: "product" | "service";
  productId: string | null;
  serviceCatalogId: string | null;
  description: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  serialNumbers: string[];
  billingMode: ServiceOrderBillingMode;
  approvalStatus: ServiceOrderItemApprovalStatus;
};

export type MobileOrderEventDto = {
  id: string;
  eventType: string;
  visibility: "internal" | "public";
  actorLabel: string | null;
  message: string;
  createdAt: string;
};

export type MobileOrderAttachmentDto = {
  id: string;
  kind: string;
  visibility: "internal" | "public";
  fileName: string;
  mimeType: string;
  caption: string | null;
  url: string | null;
  createdAt: string;
};

export type MobileServiceOrderDto = {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: ServiceOrderStatus;
  priority: ServiceOrderPriority;
  publicToken: string;
  publicUrl: string;
  typeName: string | null;
  defaultBillingMode: ServiceOrderBillingMode;
  clientId: string;
  clientName: string;
  clientPhone: string | null;
  addressLabel: string | null;
  latitude: number | null;
  longitude: number | null;
  assignedTechnicianId: string | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  estimatedDurationMinutes: number;
  slaResolutionDueAt: string | null;
  enRouteAt: string | null;
  checkedInAt: string | null;
  completedAt: string | null;
  laborMinutes: number | null;
  technicalReport: string | null;
  customerSummary: string | null;
  customerSignedAt: string | null;
  customerSignedByName: string | null;
  updatedAt: string;
  items: MobileOrderItemDto[];
  checklists: MobileChecklistDto[];
  events: MobileOrderEventDto[];
  attachments: MobileOrderAttachmentDto[];
};

export type MobileVanStockItemDto = {
  locationId: string;
  locationName: string;
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  salePrice: number;
  trackSerial: boolean;
};

export type MobileCatalogProductDto = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  salePrice: number;
  trackSerial: boolean;
};

export type MobileCatalogServiceDto = {
  id: string;
  code: string | null;
  name: string;
  unit: string;
  unitPrice: number;
};

export type MobileAiQuotaDto = {
  enabled: boolean;
  voiceCloseEnabled: boolean;
  mode: "platform_included" | "byok";
  model: string;
  usedThisMonth: number;
  monthlyLimit: number | null;
};

export type MobileSyncPullResponse = {
  serverTime: string;
  fullSync: boolean;
  orders: MobileServiceOrderDto[];
  vanStock: MobileVanStockItemDto[];
  catalog: {
    products: MobileCatalogProductDto[];
    services: MobileCatalogServiceDto[];
  };
  aiQuota: MobileAiQuotaDto;
};

export type MobileSyncMutation =
  | {
      clientMutationId: string;
      type: "transition_status";
      serviceOrderId: string;
      nextStatus: ServiceOrderStatus;
      latitude?: number | null;
      longitude?: number | null;
      note?: string | null;
      occurredAt?: string;
    }
  | {
      clientMutationId: string;
      type: "update_checklist_item";
      serviceOrderId: string;
      checklistId: string;
      itemId: string;
      status: "pending" | "ok" | "fail" | "na";
      value?: string | null;
      note?: string | null;
      occurredAt?: string;
    }
  | {
      clientMutationId: string;
      type: "add_item";
      serviceOrderId: string;
      itemKind: "product" | "service";
      productId?: string | null;
      serviceCatalogId?: string | null;
      description: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      serialNumbers?: string[];
      billingMode: ServiceOrderBillingMode;
      requestCustomerApproval?: boolean;
      occurredAt?: string;
    }
  | {
      clientMutationId: string;
      type: "save_report";
      serviceOrderId: string;
      technicalReport?: string | null;
      customerSummary?: string | null;
      laborMinutes?: number | null;
      customerSignedByName?: string | null;
      customerSignatureDataUrl?: string | null;
      occurredAt?: string;
    }
  | {
      clientMutationId: string;
      type: "add_comment";
      serviceOrderId: string;
      visibility: "internal" | "public";
      message: string;
      occurredAt?: string;
    }
  | {
      clientMutationId: string;
      type: "register_attachment";
      serviceOrderId: string;
      fileKey: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      kind: "photo_before" | "photo_during" | "photo_after" | "photo_annotated" | "voice_audio" | "signature" | "document";
      visibility: "internal" | "public";
      caption?: string | null;
      occurredAt?: string;
    };

export type MobileSyncMutationResult = {
  clientMutationId: string;
  status: "applied" | "duplicate" | "error";
  error?: string;
  serverEntityId?: string;
};

export type MobileSyncPushResponse = {
  serverTime: string;
  results: MobileSyncMutationResult[];
};

export type VoiceCloseDetectedItem = {
  itemKind: "product" | "service";
  description: string;
  matchedCatalogId: string | null;
  matchedCatalogCode: string | null;
  quantity: number;
  unit: string;
  unitPrice: number;
  serialNumbers: string[];
  billingMode: ServiceOrderBillingMode;
  confidence: "high" | "medium" | "low";
};

export type VoiceCloseChecklistSuggestion = {
  label: string;
  status: "ok" | "fail" | "na";
  note: string | null;
};

export type VoiceCloseFollowUpOpportunity = {
  title: string;
  notes: string;
  estimatedValue: number | null;
};

export type VoiceCloseAiResult = {
  transcript: string;
  technicalReport: string;
  customerSummary: string;
  detectedItems: VoiceCloseDetectedItem[];
  checklistSuggestions: VoiceCloseChecklistSuggestion[];
  followUpOpportunities: VoiceCloseFollowUpOpportunity[];
  suggestedLaborMinutes: number | null;
  meta: {
    model: string;
    billingMode: "platform_included" | "byok";
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    usedThisMonth: number;
    monthlyLimit: number | null;
  };
};
