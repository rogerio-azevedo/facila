import { z } from "zod";

export const productInvoiceItemSchema = z.object({
  lineNumber: z.coerce.number().int().min(1),
  sku: z.string().trim().min(1).max(64),
  gtin: z.string().trim().max(14).optional().nullable(),
  description: z.string().trim().min(1).max(120),
  ncm: z.string().regex(/^\d{8}$/, "NCM deve conter 8 dígitos."),
  cest: z.string().regex(/^\d{7}$/).optional().nullable(),
  cfop: z.string().regex(/^\d{4}$/, "CFOP deve conter 4 dígitos."),
  unit: z.string().trim().min(1).max(6).default("UN"),
  quantity: z.coerce.number().positive(),
  unitPrice: z.coerce.number().min(0),
  discount: z.coerce.number().min(0).default(0),
  freight: z.coerce.number().min(0).default(0),
  insurance: z.coerce.number().min(0).default(0),
  other: z.coerce.number().min(0).default(0),
  origin: z.coerce.number().int().min(0).max(8).default(0),
  csosn: z.string().trim().max(3).optional().nullable(),
  serialNumbers: z.array(z.string()).default([]),
});

export type ProductInvoiceItemInput = z.infer<typeof productInvoiceItemSchema>;
