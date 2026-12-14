import { z } from "zod";

export const contractDocumentCommunicationChannelSchema = z.enum([
  "email",
  "whatsapp_link",
  "public_link",
]);

export type ContractDocumentCommunicationChannel = z.infer<
  typeof contractDocumentCommunicationChannelSchema
>;

export const contractDocumentCommunicationKindSchema = z.enum([
  "invite",
  "otp",
  "reminder",
  "signed_copy",
  "canceled_notice",
  "rejected_notice",
]);

export type ContractDocumentCommunicationKind = z.infer<
  typeof contractDocumentCommunicationKindSchema
>;

export const logContractWhatsappShareSchema = z.object({
  documentId: z.uuid(),
  signerId: z.uuid().optional().nullable(),
  recipient: z.string().trim().min(2).max(180),
  messagePreview: z.string().trim().max(600).optional().nullable(),
});

export type LogContractWhatsappShareInput = z.infer<typeof logContractWhatsappShareSchema>;
