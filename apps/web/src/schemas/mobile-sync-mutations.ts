import { SERVICE_ORDER_BILLING_MODES, SERVICE_ORDER_STATUSES } from "@facila/shared";
import { z } from "zod";

const billingModeSchema = z.enum(SERVICE_ORDER_BILLING_MODES);
const statusSchema = z.enum(SERVICE_ORDER_STATUSES);

export const mobileSyncMutationSchema = z.discriminatedUnion("type", [
  z.object({
    clientMutationId: z.string().trim().min(8).max(120),
    type: z.literal("transition_status"),
    serviceOrderId: z.uuid(),
    nextStatus: statusSchema,
    latitude: z.number().min(-90).max(90).optional().nullable(),
    longitude: z.number().min(-180).max(180).optional().nullable(),
    note: z.string().trim().max(500).optional().nullable(),
    occurredAt: z.string().optional(),
  }),
  z.object({
    clientMutationId: z.string().trim().min(8).max(120),
    type: z.literal("update_checklist_item"),
    serviceOrderId: z.uuid(),
    checklistId: z.uuid(),
    itemId: z.string().trim().min(1).max(120),
    status: z.enum(["pending", "ok", "fail", "na"]),
    value: z.string().max(500).optional().nullable(),
    note: z.string().max(1000).optional().nullable(),
    occurredAt: z.string().optional(),
  }),
  z.object({
    clientMutationId: z.string().trim().min(8).max(120),
    type: z.literal("add_item"),
    serviceOrderId: z.uuid(),
    itemKind: z.enum(["product", "service"]),
    productId: z.uuid().optional().nullable(),
    serviceCatalogId: z.uuid().optional().nullable(),
    description: z.string().trim().min(2).max(200),
    unit: z.string().trim().min(1).max(20).default("UN"),
    quantity: z.number().positive(),
    unitPrice: z.number().min(0),
    serialNumbers: z.array(z.string().trim().min(1).max(120)).max(50).optional().default([]),
    billingMode: billingModeSchema,
    requestCustomerApproval: z.boolean().optional().default(false),
    occurredAt: z.string().optional(),
  }),
  z.object({
    clientMutationId: z.string().trim().min(8).max(120),
    type: z.literal("save_report"),
    serviceOrderId: z.uuid(),
    technicalReport: z.string().max(8000).optional().nullable(),
    customerSummary: z.string().max(4000).optional().nullable(),
    laborMinutes: z.number().int().min(0).max(10000).optional().nullable(),
    customerSignedByName: z.string().trim().max(140).optional().nullable(),
    customerSignatureDataUrl: z.string().max(500_000).optional().nullable(),
    occurredAt: z.string().optional(),
  }),
  z.object({
    clientMutationId: z.string().trim().min(8).max(120),
    type: z.literal("add_comment"),
    serviceOrderId: z.uuid(),
    visibility: z.enum(["internal", "public"]).default("internal"),
    message: z.string().trim().min(1).max(2000),
    occurredAt: z.string().optional(),
  }),
  z.object({
    clientMutationId: z.string().trim().min(8).max(120),
    type: z.literal("register_attachment"),
    serviceOrderId: z.uuid(),
    fileKey: z.string().trim().min(10).max(400),
    fileName: z.string().trim().min(1).max(160),
    mimeType: z.string().trim().min(3).max(100),
    fileSize: z.number().int().min(1).max(15 * 1024 * 1024),
    kind: z.enum([
      "photo_before",
      "photo_during",
      "photo_after",
      "photo_annotated",
      "voice_audio",
      "signature",
      "document",
    ]),
    visibility: z.enum(["internal", "public"]).default("public"),
    caption: z.string().trim().max(300).optional().nullable(),
    occurredAt: z.string().optional(),
  }),
]);

export const mobileSyncPushSchema = z.object({
  mutations: z.array(mobileSyncMutationSchema).min(1).max(100),
});

export const mobilePresignUploadSchema = z.object({
  serviceOrderId: z.uuid(),
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(100),
  fileSize: z.number().int().min(1).max(15 * 1024 * 1024),
});

export type MobileSyncMutationInput = z.infer<typeof mobileSyncMutationSchema>;
export type MobileSyncPushInput = z.infer<typeof mobileSyncPushSchema>;
export type MobilePresignUploadInput = z.infer<typeof mobilePresignUploadSchema>;
