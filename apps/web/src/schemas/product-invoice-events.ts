import { z } from "zod";

export const productInvoiceCancelSchema = z.object({
  productInvoiceId: z.uuid(),
  justification: z
    .string()
    .trim()
    .min(15, "A justificativa de cancelamento deve ter pelo menos 15 caracteres.")
    .max(255, "Máximo de 255 caracteres."),
});

export const productInvoiceCceSchema = z.object({
  productInvoiceId: z.uuid(),
  correctionText: z
    .string()
    .trim()
    .min(15, "O texto da Carta de Correção deve ter pelo menos 15 caracteres.")
    .max(1000, "Máximo de 1000 caracteres."),
});

export type ProductInvoiceCancelInput = z.infer<typeof productInvoiceCancelSchema>;
export type ProductInvoiceCceInput = z.infer<typeof productInvoiceCceSchema>;
