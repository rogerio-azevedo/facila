import {
  serviceOrderOriginSchema,
  serviceOrderPrioritySchema,
  serviceOrderStatusSchema,
  type ServiceOrderPriority,
  type ServiceOrderStatus,
} from "@facila/shared";
import { z } from "zod";

const optionalUuid = z
  .union([z.literal(""), z.null(), z.undefined(), z.uuid()])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

const optionalUserId = z
  .union([z.literal(""), z.null(), z.undefined(), z.string().min(1)])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

const optionalIsoDate = z
  .union([z.literal(""), z.null(), z.undefined(), z.string().min(4)])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

export const serviceOrderCreateSchema = z.object({
  title: z.string().trim().min(3, "Informe um título para a OS").max(180),
  description: z.string().trim().max(4000).optional().nullable(),
  clientId: z.uuid("Selecione um cliente"),
  addressId: optionalUuid,
  contractId: optionalUuid,
  primaryAssetUnitId: optionalUuid,
  typeId: optionalUuid,
  assignedTechnicianId: optionalUserId,
  status: serviceOrderStatusSchema.optional(),
  priority: serviceOrderPrioritySchema.default("normal"),
  origin: serviceOrderOriginSchema.default("manual"),
  externalRef: z.string().trim().max(120).optional().nullable(),
  scheduledStartAt: optionalIsoDate,
  estimatedDurationMinutes: z.coerce.number().int().min(15).max(1440).default(60),
  internalNotes: z.string().trim().max(4000).optional().nullable(),
});

export const serviceOrderUpdateScheduleSchema = z.object({
  serviceOrderId: z.uuid(),
  assignedTechnicianId: optionalUserId,
  scheduledStartAt: optionalIsoDate,
  estimatedDurationMinutes: z.coerce.number().int().min(15).max(1440).optional(),
});

export const serviceOrderTransitionSchema = z.object({
  serviceOrderId: z.uuid(),
  nextStatus: serviceOrderStatusSchema,
  note: z.string().trim().max(1000).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
});

export const serviceOrderReportSchema = z.object({
  serviceOrderId: z.uuid(),
  technicalReport: z.string().trim().max(8000).optional().nullable(),
  customerSummary: z.string().trim().max(4000).optional().nullable(),
  internalNotes: z.string().trim().max(4000).optional().nullable(),
  laborMinutes: z
    .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().int().min(0).max(100000)])
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  customerSignedByName: z.string().trim().max(140).optional().nullable(),
  customerSignatureDataUrl: z.string().max(500_000).optional().nullable(),
});

export const publicQuoteDecisionSchema = z.object({
  token: z.string().min(16),
  decision: z.enum(["approve", "reject"]),
  approverName: z.string().trim().min(2, "Informe seu nome completo").max(140),
  reason: z.string().trim().max(1000).optional().nullable(),
});

export const publicServiceOrderRatingSchema = z.object({
  token: z.string().min(16),
  rating: z.coerce.number().int().min(1).max(5),
  feedback: z.string().trim().max(1000).optional().nullable(),
});

export const publicQrAssetTicketSchema = z.object({
  qrToken: z.string().trim().min(16),
  requesterName: z.string().trim().min(2, "Informe seu nome.").max(120),
  requesterPhone: z.string().trim().max(40).optional().nullable(),
  description: z
    .string()
    .trim()
    .min(8, "Descreva brevemente o problema observado.")
    .max(2000),
  priority: z.enum(["normal", "high", "urgent"]).default("normal"),
});

export type ServiceOrderCreateInput = z.infer<typeof serviceOrderCreateSchema>;

export type ServiceOrderListQuery = {
  q: string;
  status: "all" | ServiceOrderStatus;
  priority: "all" | ServiceOrderPriority;
  technicianId: string;
  view: "list" | "kanban" | "timeline" | "map";
};

export function parseServiceOrderListQuery(
  raw: Record<string, string | string[] | undefined>,
): ServiceOrderListQuery {
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const statusParsed = serviceOrderStatusSchema.safeParse(raw.status);
  const priorityParsed = serviceOrderPrioritySchema.safeParse(raw.priority);
  const technicianId = typeof raw.technicianId === "string" ? raw.technicianId.trim() : "";
  const view =
    raw.view === "kanban" || raw.view === "timeline" || raw.view === "map"
      ? raw.view
      : "list";

  return {
    q,
    status: statusParsed.success ? statusParsed.data : "all",
    priority: priorityParsed.success ? priorityParsed.data : "all",
    technicianId,
    view,
  };
}
