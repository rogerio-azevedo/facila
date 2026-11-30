import { z } from "zod";

export const bankWebhookEventStatusSchema = z.enum([
  "received",
  "processed",
  "ignored",
  "failed",
]);

export type BankWebhookEventStatus = z.infer<typeof bankWebhookEventStatusSchema>;

export const bankWebhookEventStatusLabels: Record<BankWebhookEventStatus, string> = {
  received: "Recebido",
  processed: "Processado",
  ignored: "Ignorado",
  failed: "Falhou",
};
