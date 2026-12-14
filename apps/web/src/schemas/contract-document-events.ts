import { z } from "zod";

export const contractDocumentEventTypeSchema = z.enum([
  "created",
  "edited",
  "external_pdf_uploaded",
  "frozen",
  "sent",
  "viewed",
  "otp_requested",
  "otp_verified",
  "otp_failed",
  "signed",
  "rejected",
  "reminder_sent",
  "whatsapp_shared",
  "pades_sealed",
  "tsa_timestamped",
  "completed",
  "canceled",
  "expired",
  "contract_activated",
]);

export type ContractDocumentEventType = z.infer<typeof contractDocumentEventTypeSchema>;

export const contractDocumentEventSchema = z.object({
  documentId: z.uuid(),
  signerId: z.uuid().optional().nullable(),
  eventType: contractDocumentEventTypeSchema,
  actorType: z.enum(["internal_user", "signer", "system"]).default("internal_user"),
  actorLabel: z.string().trim().max(180).optional().nullable(),
  summary: z.string().trim().min(1).max(1000),
  ipAddress: z.string().max(64).optional().nullable(),
  userAgent: z.string().max(1000).optional().nullable(),
  metadataJson: z.record(z.string(), z.unknown()).optional().nullable(),
});

export type ContractDocumentEventInput = z.infer<typeof contractDocumentEventSchema>;
