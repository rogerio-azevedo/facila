import { z } from "zod";

export const productInvoiceInutilizationSchema = z.object({
  issuerId: z.uuid(),
  environment: z.enum(["homologacao", "producao"]),
  series: z.coerce.number().int().min(1).max(999),
  startNumber: z.coerce.number().int().min(1).max(999_999_999),
  endNumber: z.coerce.number().int().min(1).max(999_999_999),
  year: z.coerce.number().int().min(2020).max(2099).optional(),
  justification: z
    .string()
    .trim()
    .min(15, "A justificativa de inutilização deve ter pelo menos 15 caracteres.")
    .max(255, "Máximo de 255 caracteres."),
}).refine((d) => d.endNumber >= d.startNumber, {
  message: "Número final deve ser maior ou igual ao inicial.",
  path: ["endNumber"],
}).refine((d) => d.endNumber - d.startNumber < 1000, {
  message: "Inutilize no máximo 1.000 números por solicitação.",
  path: ["endNumber"],
});

export type ProductInvoiceInutilizationInput = z.infer<
  typeof productInvoiceInutilizationSchema
>;
