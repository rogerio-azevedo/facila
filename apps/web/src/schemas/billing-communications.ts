import { z } from "zod";

export const billingCommunicationChannelSchema = z.enum(["email", "whatsapp"]);
export const billingCommunicationKindSchema = z.enum([
  "invoice_package",
  "manual_resend",
  "reminder_before",
  "due_today",
  "overdue",
]);
export const billingCommunicationStatusSchema = z.enum(["sent", "failed"]);

export type BillingCommunicationChannel = z.infer<typeof billingCommunicationChannelSchema>;
export type BillingCommunicationKind = z.infer<typeof billingCommunicationKindSchema>;
export type BillingCommunicationStatus = z.infer<typeof billingCommunicationStatusSchema>;

export const sendBillingEmailSchema = z.object({
  accountReceivableId: z.uuid({ error: "Título a receber inválido" }),
  kind: billingCommunicationKindSchema.default("invoice_package"),
});

export const logWhatsappCommunicationSchema = z.object({
  accountReceivableId: z.uuid({ error: "Título a receber inválido" }),
  recipient: z.string().trim().min(3).max(160),
  kind: billingCommunicationKindSchema.default("manual_resend"),
});

export type SendBillingEmailInput = z.infer<typeof sendBillingEmailSchema>;
export type LogWhatsappCommunicationInput = z.infer<typeof logWhatsappCommunicationSchema>;

export const billingCommunicationChannelLabels: Record<BillingCommunicationChannel, string> = {
  email: "E-mail",
  whatsapp: "WhatsApp",
};

export const billingCommunicationKindLabels: Record<BillingCommunicationKind, string> = {
  invoice_package: "Envio de faturamento",
  manual_resend: "Reenvio / 2ª via",
  reminder_before: "Lembrete pré-vencimento",
  due_today: "Vence hoje",
  overdue: "Aviso de atraso",
};

export const billingCommunicationStatusLabels: Record<BillingCommunicationStatus, string> = {
  sent: "Enviado",
  failed: "Falha",
};
