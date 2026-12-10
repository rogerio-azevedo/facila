import { stockLocationTypeSchema, type StockLocationType } from "@facila/shared";
import { z } from "zod";

export const stockLocationTypeLabels: Record<StockLocationType, string> = {
  warehouse: "Almoxarifado / Estoque",
  technician_van: "Viatura / Técnico",
  rma: "RMA / Garantia",
};

export const stockLocationSchema = z.object({
  name: z.string().trim().min(2, "Nome do local é obrigatório").max(120),
  code: z
    .string()
    .trim()
    .max(48)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  type: stockLocationTypeSchema.default("warehouse"),
  technicianUserId: z
    .union([z.literal(""), z.null(), z.string().min(1)])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  isDefault: z.boolean().default(false),
  active: z.boolean().default(true),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export type StockLocationInput = z.infer<typeof stockLocationSchema>;

export type StockLocationFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: boolean;
  id?: string;
};
