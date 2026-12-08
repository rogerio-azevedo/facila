import { z } from "zod";

export const costCenterStatusSchema = z.enum(["active", "archived"]);

const optionalCode = z
  .string()
  .trim()
  .max(32, { error: "Código deve ter no máximo 32 caracteres" })
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value));

export const costCenterSchema = z.object({
  code: optionalCode,
  name: z
    .string()
    .trim()
    .min(2, { error: "Nome deve ter ao menos 2 caracteres" })
    .max(160, { error: "Nome deve ter no máximo 160 caracteres" }),
});

export const costCenterUpdateSchema = costCenterSchema;

export type CostCenterInput = z.infer<typeof costCenterSchema>;

export type CostCenterFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  costCenterId?: string;
};
