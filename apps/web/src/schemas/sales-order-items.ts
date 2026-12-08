import { z } from "zod";

const serialNumbersSchema = z
  .union([
    z.array(z.string().trim().min(1)),
    z.string().transform((v) =>
      v
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ])
  .default([]);

export const salesOrderItemSchema = z.object({
  productId: z.uuid("Selecione um produto"),
  quantity: z.coerce.number().positive("Quantidade deve ser maior que zero"),
  unitPrice: z.coerce.number().min(0, "Preço unitário inválido"),
  discount: z.coerce.number().min(0).default(0),
  cfop: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || v.length === 4, {
      message: "CFOP deve conter 4 dígitos",
    })
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  serialNumbers: serialNumbersSchema,
});

export const salesOrderItemsArraySchema = z
  .array(salesOrderItemSchema)
  .min(1, "Adicione ao menos um item ao pedido");

export type SalesOrderItemInput = z.infer<typeof salesOrderItemSchema>;
