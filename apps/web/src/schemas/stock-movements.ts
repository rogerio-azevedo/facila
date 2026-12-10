import { stockMovementTypeSchema, type StockMovementType } from "@facila/shared";
import { z } from "zod";

export const stockMovementTypeLabels: Record<StockMovementType, string> = {
  in_purchase: "Entrada (Compra)",
  in_return: "Entrada (Retorno)",
  out_sale: "Saída (Venda)",
  out_service_order: "Consumo em OS",
  transfer_out: "Transferência (Saída)",
  transfer_in: "Transferência (Entrada)",
  adjustment: "Ajuste de Inventário",
  rma_in: "Entrada em RMA/Garantia",
  rma_out: "Saída de RMA/Garantia",
};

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

export const stockMovementCreateSchema = z.object({
  productId: z.uuid("Selecione um produto"),
  locationId: z.uuid("Selecione o local de estoque"),
  movementType: stockMovementTypeSchema,
  quantity: z.coerce.number().positive("A quantidade deve ser maior que zero"),
  adjustmentDirection: z.enum(["in", "out"]).optional(),
  unitCost: z
    .union([z.literal(""), z.null(), z.coerce.number().min(0)])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  serialNumbers: serialNumbersSchema,
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const stockTransferSchema = z
  .object({
    productId: z.uuid("Selecione um produto"),
    fromLocationId: z.uuid("Selecione a origem"),
    toLocationId: z.uuid("Selecione o destino"),
    quantity: z.coerce.number().positive("A quantidade deve ser maior que zero"),
    serialNumbers: serialNumbersSchema,
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .refine((data) => data.fromLocationId !== data.toLocationId, {
    message: "Origem e destino precisam ser locais diferentes",
    path: ["toLocationId"],
  });

export type StockMovementCreateInput = z.infer<typeof stockMovementCreateSchema>;
export type StockTransferInput = z.infer<typeof stockTransferSchema>;

export type StockMovementFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: boolean;
};
