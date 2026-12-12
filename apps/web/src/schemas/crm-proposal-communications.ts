import { z } from "zod";

export const crmProposalCommunicationChannelSchema = z.enum([
  "email",
  "whatsapp_link",
  "public_link",
]);

export const sendCrmProposalEmailSchema = z.object({
  proposalId: z.uuid(),
  recipients: z
    .array(z.string().trim().email("Informe endereços de e-mail válidos."))
    .min(1, "Informe ao menos um destinatário.")
    .max(10),
  subject: z.string().trim().min(3, "Informe o assunto do e-mail.").max(240),
  message: z.string().trim().min(5, "Informe a mensagem do e-mail.").max(4000),
  includePdfAttachment: z.boolean().default(false),
  scheduleFollowUpDays: z.coerce.number().int().min(0).max(90).optional().nullable(),
});

export const logCrmProposalWhatsappSendSchema = z.object({
  proposalId: z.uuid(),
  recipient: z.string().trim().min(2).max(180),
  messagePreview: z.string().trim().max(2000).optional().nullable(),
  scheduleFollowUpDays: z.coerce.number().int().min(0).max(90).optional().nullable(),
});

export type CrmProposalCommunicationChannel = z.infer<
  typeof crmProposalCommunicationChannelSchema
>;
export type SendCrmProposalEmailInput = z.infer<typeof sendCrmProposalEmailSchema>;
export type LogCrmProposalWhatsappSendInput = z.infer<typeof logCrmProposalWhatsappSendSchema>;
