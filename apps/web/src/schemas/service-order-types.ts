import {
  serviceOrderBillingModeSchema,
  serviceOrderCategorySchema,
  serviceOrderSegmentPackSchema,
} from "@facila/shared";
import { z } from "zod";

export const serviceOrderTypeColorSchema = z.enum([
  "primary",
  "navy",
  "success",
  "warning",
  "destructive",
]);

const optionalUuid = z
  .union([z.literal(""), z.null(), z.undefined(), z.uuid()])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

export const serviceOrderTypeSchema = z.object({
  name: z.string().trim().min(2, "Nome do tipo de OS é obrigatório").max(120),
  color: serviceOrderTypeColorSchema.default("primary"),
  category: serviceOrderCategorySchema.default("corrective"),
  defaultSlaResponseHours: z.coerce.number().int().min(1).max(720).default(4),
  defaultSlaResolutionHours: z.coerce.number().int().min(1).max(2160).default(24),
  defaultDurationMinutes: z.coerce.number().int().min(15).max(1440).default(60),
  defaultBillingMode: serviceOrderBillingModeSchema.default("billable_now"),
  requiresQuoteApproval: z.boolean().default(false),
  defaultChecklistTemplateId: optionalUuid,
  segmentPack: serviceOrderSegmentPackSchema.optional().nullable(),
  active: z.boolean().default(true),
});

export type ServiceOrderTypeInput = z.infer<typeof serviceOrderTypeSchema>;
