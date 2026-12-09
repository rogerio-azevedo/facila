import {
  serviceOrderBillingModeSchema,
  serviceOrderItemApprovalStatusSchema,
} from "@facila/shared";
import { z } from "zod";

const optionalUuid = z
  .union([z.literal(""), z.null(), z.undefined(), z.uuid()])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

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

export const serviceOrderItemCreateSchema = z.object({
  serviceOrderId: z.uuid(),
  itemKind: z.enum(["product", "service"]),
  productId: optionalUuid,
  serviceCatalogId: optionalUuid,
  assetUnitId: optionalUuid,
  stockLocationId: optionalUuid,
  description: z.string().trim().min(2, "Descrição obrigatória").max(200),
  unit: z.string().trim().min(1).max(12).default("UN"),
  quantity: z.coerce.number().positive("Quantidade deve ser maior que zero"),
  unitPrice: z.coerce.number().min(0).default(0),
  unitCost: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  serialNumbers: serialNumbersSchema,
  billingMode: serviceOrderBillingModeSchema.default("billable_now"),
  approvalStatus: serviceOrderItemApprovalStatusSchema.default("pre_approved"),
});

export type ServiceOrderItemCreateInput = z.infer<typeof serviceOrderItemCreateSchema>;
