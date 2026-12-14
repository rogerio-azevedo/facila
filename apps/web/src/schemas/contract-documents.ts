import { z } from "zod";

import { templatePageSettingsSchema, tiptapDocJsonSchema } from "./contract-templates";

export const contractDocumentKindSchema = z.enum([
  "main",
  "addendum",
  "comodato",
  "termination",
  "sales",
  "nda",
  "other",
]);

export type ContractDocumentKind = z.infer<typeof contractDocumentKindSchema>;

export const contractDocumentSourceSchema = z.enum(["template", "external_pdf"]);
export type ContractDocumentSource = z.infer<typeof contractDocumentSourceSchema>;

export const contractDocumentStatusSchema = z.enum([
  "draft",
  "in_review",
  "pending_signature",
  "partially_signed",
  "signed",
  "rejected",
  "expired",
  "canceled",
]);

export type ContractDocumentStatus = z.infer<typeof contractDocumentStatusSchema>;

export const signingOrderModeSchema = z.enum(["parallel", "sequential"]);
export type SigningOrderMode = z.infer<typeof signingOrderModeSchema>;

export const signatureLevelSchema = z.enum(["advanced", "advanced_pades", "qualified_icp"]);
export type SignatureLevel = z.infer<typeof signatureLevelSchema>;

const optionalUuid = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (!v || v === "" ? null : v));

export const createContractDocumentSchema = z.object({
  title: z.string().trim().min(2, "Informe o título do documento").max(220),
  kind: contractDocumentKindSchema.default("main"),
  sourceMode: contractDocumentSourceSchema.default("template"),
  contractId: optionalUuid,
  clientId: optionalUuid,
  templateId: optionalUuid,
  proposalId: optionalUuid,
  salesOrderId: optionalUuid,
  serviceOrderId: optionalUuid,
  readjustmentId: optionalUuid,
  parentDocumentId: optionalUuid,
  signingOrderMode: signingOrderModeSchema.default("parallel"),
  signatureLevel: signatureLevelSchema.default("advanced"),
  autoActivateContractOnSign: z.boolean().default(false),
  customFieldValuesJson: z.record(z.string(), z.string()).optional().default({}),
  editorContentJson: tiptapDocJsonSchema.optional().nullable(),
  pageSettingsJson: templatePageSettingsSchema.optional(),
  expirationDays: z.coerce.number().int().min(1).max(365).optional(),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v || v === "" ? null : v)),
});

export type CreateContractDocumentInput = z.infer<typeof createContractDocumentSchema>;

export const updateContractDocumentDraftSchema = z.object({
  title: z.string().trim().min(2, "Informe o título do documento").max(220).optional(),
  kind: contractDocumentKindSchema.optional(),
  signingOrderMode: signingOrderModeSchema.optional(),
  autoActivateContractOnSign: z.boolean().optional(),
  editorContentJson: tiptapDocJsonSchema.optional().nullable(),
  customFieldValuesJson: z.record(z.string(), z.string()).optional(),
  pageSettingsJson: templatePageSettingsSchema.optional(),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (v === undefined ? undefined : !v || v === "" ? null : v)),
});

export type UpdateContractDocumentDraftInput = z.infer<typeof updateContractDocumentDraftSchema>;

export const cancelContractDocumentSchema = z.object({
  reason: z.string().trim().min(3, "Informe o motivo do cancelamento").max(1000),
});

export const CONTRACT_DOCUMENT_KIND_LABELS: Record<ContractDocumentKind, string> = {
  main: "Contrato Principal",
  addendum: "Aditivo Contratual",
  comodato: "Termo de Comodato",
  termination: "Termo de Distrato",
  sales: "Contrato de Venda",
  nda: "Confidencialidade (NDA)",
  other: "Outro Documento",
};

export const CONTRACT_DOCUMENT_STATUS_LABELS: Record<ContractDocumentStatus, string> = {
  draft: "Rascunho",
  in_review: "Em revisão",
  pending_signature: "Aguardando assinatura",
  partially_signed: "Parcialmente assinado",
  signed: "Assinado",
  rejected: "Recusado",
  expired: "Expirado",
  canceled: "Cancelado",
};
