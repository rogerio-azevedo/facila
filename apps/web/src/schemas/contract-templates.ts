import { z } from "zod";

export const contractTemplateCategorySchema = z.enum([
  "service_contract",
  "comodato",
  "addendum",
  "termination",
  "sales_contract",
  "nda",
  "other",
]);

export type ContractTemplateCategory = z.infer<typeof contractTemplateCategorySchema>;

export const contractTemplateScopeSchema = z.enum([
  "contract",
  "proposal",
  "sales_order",
  "service_order",
  "client",
  "standalone",
]);

export type ContractTemplateScope = z.infer<typeof contractTemplateScopeSchema>;

export const templateCustomFieldSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, "Chave obrigatória")
    .max(60)
    .regex(/^[a-z0-9_]+$/, "Use apenas letras minúsculas, números e _"),
  label: z.string().trim().min(1, "Rótulo obrigatório").max(120),
  type: z.enum(["text", "textarea", "number", "currency", "date", "select"]).default("text"),
  required: z.boolean().optional().default(false),
  placeholder: z.string().trim().max(160).optional(),
  defaultValue: z.string().max(400).optional(),
  options: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
});

export const templateDefaultSignerSchema = z.object({
  role: z.enum([
    "contractor",
    "client",
    "legal_representative",
    "guarantor",
    "witness",
    "other",
  ]),
  roleLabel: z.string().trim().max(100).optional(),
  source: z.enum(["company_legal_rep", "client_primary", "manual"]).default("manual"),
  signOrder: z.coerce.number().int().min(1).max(20).optional().default(1),
});

export const templatePageSettingsSchema = z.object({
  showLogo: z.boolean().optional().default(true),
  showHeader: z.boolean().optional().default(true),
  showFooter: z.boolean().optional().default(true),
  showPageNumbers: z.boolean().optional().default(true),
  headerSubtitle: z.string().trim().max(160).optional(),
  footerText: z.string().trim().max(240).optional(),
});

export const tiptapDocJsonSchema = z.object({
  type: z.literal("doc"),
  content: z.array(z.record(z.string(), z.unknown())).optional().default([]),
});

export const contractTemplateSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do modelo").max(180),
  description: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v || v === "" ? null : v)),
  category: contractTemplateCategorySchema.default("service_contract"),
  sourceScope: contractTemplateScopeSchema.default("contract"),
  contentJson: tiptapDocJsonSchema,
  customFieldsSchema: z.array(templateCustomFieldSchema).max(40).default([]),
  defaultSignersConfig: z.array(templateDefaultSignerSchema).max(10).default([]),
  pageSettingsJson: templatePageSettingsSchema.default({
    showLogo: true,
    showHeader: true,
    showFooter: true,
    showPageNumbers: true,
  }),
  isActive: z.boolean().default(true),
});

export type ContractTemplateInput = z.infer<typeof contractTemplateSchema>;

export const CONTRACT_TEMPLATE_CATEGORY_LABELS: Record<ContractTemplateCategory, string> = {
  service_contract: "Prestação de Serviços",
  comodato: "Comodato / Locação",
  addendum: "Aditivo Contratual",
  termination: "Distrato / Rescisão",
  sales_contract: "Compra e Venda",
  nda: "Confidencialidade (NDA)",
  other: "Outro Documento",
};

export const CONTRACT_TEMPLATE_SCOPE_LABELS: Record<ContractTemplateScope, string> = {
  contract: "Contrato Recorrente",
  proposal: "Proposta Comercial (CRM)",
  sales_order: "Pedido de Venda",
  service_order: "Ordem de Serviço",
  client: "Cliente",
  standalone: "Avulso",
};
