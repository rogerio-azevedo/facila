import { z } from "zod";

import { readjustmentIndexSchema } from "@/schemas/contracts";

const optionalNumber = z
  .union([z.coerce.number(), z.literal("")])
  .optional()
  .transform((v) => (v === "" || v === undefined || Number.isNaN(v) ? undefined : v))
  .pipe(z.number().optional());

export const contractReadjustmentSchema = z
  .object({
    contractId: z.uuid({ error: "Contrato obrigatório" }),
    mode: z.enum(["percent", "amount"]).default("percent"),
    percentApplied: optionalNumber,
    newAmount: optionalNumber,
    indexUsed: readjustmentIndexSchema.default("IPCA"),
    effectiveDate: z.coerce.date({ error: "Data de vigência obrigatória" }),
    notes: z
      .string()
      .max(1000)
      .trim()
      .optional()
      .or(z.literal(""))
      .transform((v) => (v === "" ? undefined : v))
      .pipe(z.string().optional()),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "percent") {
      if (data.percentApplied === undefined) {
        ctx.addIssue({
          code: "custom",
          message: "Informe o percentual de reajuste",
          path: ["percentApplied"],
        });
      } else if (data.percentApplied <= -100 || data.percentApplied > 500) {
        ctx.addIssue({
          code: "custom",
          message: "Percentual deve estar entre -99,99% e 500%",
          path: ["percentApplied"],
        });
      }
    } else if (data.newAmount === undefined || data.newAmount <= 0) {
      ctx.addIssue({
        code: "custom",
        message: "Informe o novo valor maior que zero",
        path: ["newAmount"],
      });
    }
  });

export type ContractReadjustmentInput = z.infer<typeof contractReadjustmentSchema>;

export const deleteContractReadjustmentSchema = z.object({
  contractId: z.uuid({ error: "Contrato obrigatório" }),
  readjustmentId: z.uuid({ error: "Reajuste obrigatório" }),
});

export type DeleteContractReadjustmentInput = z.infer<typeof deleteContractReadjustmentSchema>;

export type ContractReadjustmentFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  readjustmentId?: string;
  newAmount?: string;
  effectiveDate?: string;
};
