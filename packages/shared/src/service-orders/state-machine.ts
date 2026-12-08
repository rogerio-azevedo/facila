import { z } from "zod";

export const SERVICE_ORDER_STATUSES = [
  "open",
  "quote_pending",
  "scheduled",
  "en_route",
  "in_progress",
  "awaiting_parts",
  "awaiting_approval",
  "completed",
  "invoiced",
  "canceled",
] as const;
export type ServiceOrderStatus = (typeof SERVICE_ORDER_STATUSES)[number];
export const serviceOrderStatusSchema = z.enum(SERVICE_ORDER_STATUSES);

export const SERVICE_ORDER_PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type ServiceOrderPriority = (typeof SERVICE_ORDER_PRIORITIES)[number];
export const serviceOrderPrioritySchema = z.enum(SERVICE_ORDER_PRIORITIES);

export const SERVICE_ORDER_ORIGINS = [
  "manual",
  "recurring_contract",
  "qr_portal",
  "webhook",
] as const;
export type ServiceOrderOrigin = (typeof SERVICE_ORDER_ORIGINS)[number];
export const serviceOrderOriginSchema = z.enum(SERVICE_ORDER_ORIGINS);

export const SERVICE_ORDER_CATEGORIES = [
  "installation",
  "preventive",
  "corrective",
  "removal",
  "inspection",
  "quote",
] as const;
export type ServiceOrderCategory = (typeof SERVICE_ORDER_CATEGORIES)[number];
export const serviceOrderCategorySchema = z.enum(SERVICE_ORDER_CATEGORIES);

export const SERVICE_ORDER_BILLING_MODES = [
  "included_in_contract",
  "comodato",
  "warranty",
  "billable_now",
  "billable_next_cycle",
] as const;
export type ServiceOrderBillingMode = (typeof SERVICE_ORDER_BILLING_MODES)[number];
export const serviceOrderBillingModeSchema = z.enum(SERVICE_ORDER_BILLING_MODES);

export const SERVICE_ORDER_ITEM_APPROVAL_STATUSES = [
  "pre_approved",
  "pending_customer",
  "approved",
  "rejected",
] as const;
export type ServiceOrderItemApprovalStatus =
  (typeof SERVICE_ORDER_ITEM_APPROVAL_STATUSES)[number];
export const serviceOrderItemApprovalStatusSchema = z.enum(
  SERVICE_ORDER_ITEM_APPROVAL_STATUSES,
);

export const SERVICE_ORDER_SEGMENT_PACKS = [
  "security_monitoring",
  "hvac",
  "solar",
  "it_msp",
  "general",
] as const;
export type ServiceOrderSegmentPack = (typeof SERVICE_ORDER_SEGMENT_PACKS)[number];
export const serviceOrderSegmentPackSchema = z.enum(SERVICE_ORDER_SEGMENT_PACKS);

export const SERVICE_ORDER_TRANSITIONS: Record<
  ServiceOrderStatus,
  readonly ServiceOrderStatus[]
> = {
  open: ["quote_pending", "scheduled", "in_progress", "canceled"],
  quote_pending: ["scheduled", "open", "canceled"],
  scheduled: ["en_route", "in_progress", "quote_pending", "open", "canceled"],
  en_route: ["in_progress", "scheduled", "canceled"],
  in_progress: ["awaiting_parts", "awaiting_approval", "completed", "scheduled"],
  awaiting_parts: ["scheduled", "in_progress", "canceled"],
  awaiting_approval: ["in_progress", "scheduled", "canceled"],
  completed: ["invoiced", "in_progress"],
  invoiced: [],
  canceled: ["open"],
};

export function canTransitionServiceOrder(
  from: ServiceOrderStatus,
  to: ServiceOrderStatus,
): boolean {
  if (from === to) {
    return false;
  }
  return SERVICE_ORDER_TRANSITIONS[from].includes(to);
}

export function getAllowedServiceOrderTransitions(
  from: ServiceOrderStatus,
): readonly ServiceOrderStatus[] {
  return SERVICE_ORDER_TRANSITIONS[from];
}
