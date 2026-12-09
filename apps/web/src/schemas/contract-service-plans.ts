import { z } from "zod";

const optionalUuid = z
  .union([z.literal(""), z.null(), z.undefined(), z.uuid()])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

const optionalTextId = z
  .union([z.literal(""), z.null(), z.undefined(), z.string().trim().min(1)])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

export const preventiveFrequencySchema = z.enum([
  "monthly",
  "bimonthly",
  "quarterly",
  "semiannual",
  "annual",
]);

export const contractServicePlanCreateSchema = z.object({
  contractId: z.uuid("Selecione um contrato ativo."),
  name: z.string().trim().min(3, "Informe o nome do plano preventivo.").max(140),
  typeId: optionalUuid,
  checklistTemplateId: optionalUuid,
  defaultTechnicianId: optionalTextId,
  frequency: preventiveFrequencySchema.default("monthly"),
  dayOfMonth: z.coerce.number().int().min(1).max(28).default(10),
  leadDays: z.coerce.number().int().min(0).max(30).default(5),
  nextRunDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data da próxima preventiva (AAAA-MM-DD)."),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export type ContractServicePlanCreateInput = z.infer<
  typeof contractServicePlanCreateSchema
>;
