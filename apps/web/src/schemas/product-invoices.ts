import { z } from "zod";

export const productInvoiceEmitFromSalesOrderSchema = z.object({
  salesOrderId: z.uuid("Selecione um pedido de venda válido."),
  issuerId: z.uuid("Selecione um emissor com NF-e habilitada."),
  finNfe: z.coerce.number().int().refine((v) => v === 1 || v === 4, "Finalidade inválida.").default(1),
  referencedAccessKey: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => {
      const digits = (v ?? "").replace(/\D/g, "");
      return digits.length === 44 ? digits : null;
    }),
  indPres: z.coerce.number().int().min(0).max(9).default(1),
  additionalInfo: z.string().trim().max(4000).optional().nullable(),
});

export const productInvoiceReturnSchema = z.object({
  originalInvoiceId: z.uuid(),
  natOp: z.string().trim().min(3).max(60).default("Devolução de mercadoria"),
  additionalInfo: z.string().trim().max(2000).optional().nullable(),
});

export const productInvoiceListQuerySchema = z.object({
  q: z.string().trim().optional().default(""),
  status: z.string().trim().optional().default("all"),
  environment: z.enum(["all", "homologacao", "producao"]).optional().default("all"),
});

export type ProductInvoiceEmitFromSalesOrderInput = z.infer<
  typeof productInvoiceEmitFromSalesOrderSchema
>;
export type ProductInvoiceListQuery = z.infer<typeof productInvoiceListQuerySchema>;
