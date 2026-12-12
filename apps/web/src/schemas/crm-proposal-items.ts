import { z } from "zod";

export const crmProposalItemKindSchema = z.enum(["product", "service", "custom"]);
export const crmProposalBillingKindSchema = z.enum(["one_time", "recurring"]);

export const crmProposalItemSchema = z.object({
  itemKind: crmProposalItemKindSchema.default("product"),
  billingKind: crmProposalBillingKindSchema.default("one_time"),
  productId: z.uuid().optional().nullable(),
  serviceCatalogId: z.uuid().optional().nullable(),
  sectionName: z.string().trim().max(120).optional().nullable(),
  skuOrCode: z.string().trim().max(64).optional().nullable(),
  description: z.string().trim().min(2, "Informe a descrição do item.").max(180),
  detailedDescription: z.string().trim().max(1000).optional().nullable(),
  unit: z.string().trim().min(1).max(16).default("UN"),
  quantity: z.coerce.number().positive("Quantidade deve ser maior que zero.").max(999999),
  unitPrice: z.coerce.number().min(0, "Preço unitário inválido.").max(999999999),
  unitCostSnapshot: z.coerce.number().min(0).max(999999999).optional().nullable(),
  discount: z.coerce.number().min(0).max(999999999).default(0),
  billingCycle: z
    .enum(["monthly", "quarterly", "semiannual", "annual"])
    .optional()
    .nullable(),
});

export const crmProposalItemsArraySchema = z
  .array(crmProposalItemSchema)
  .min(1, "Adicione ao menos um item na proposta.")
  .max(100);

export type CrmProposalItemInput = z.infer<typeof crmProposalItemSchema>;
