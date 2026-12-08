import {
  assetOwnershipTypeSchema,
  assetStatusSchema,
  type AssetOwnershipType,
  type AssetStatus,
} from "@facila/shared";
import { z } from "zod";

export const assetOwnershipTypeLabels: Record<AssetOwnershipType, string> = {
  company_stock: "Estoque da empresa",
  sold_to_client: "Vendido ao cliente",
  comodato: "Comodato",
  rented: "Locação",
  client_owned: "Próprio do cliente",
};

export const assetStatusLabels: Record<AssetStatus, string> = {
  in_stock: "Em estoque",
  with_technician: "Com técnico / viatura",
  installed: "Instalado no cliente",
  in_maintenance: "Em manutenção",
  rma_warranty: "RMA / Garantia",
  retired: "Baixado / Descartado",
};

const optionalUuid = z
  .union([z.literal(""), z.null(), z.undefined(), z.uuid()])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

const optionalYmd = z
  .union([z.literal(""), z.null(), z.undefined(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

export const assetUnitSchema = z.object({
  productId: optionalUuid,
  name: z.string().trim().min(2, "Nome do equipamento é obrigatório").max(140),
  brand: z.string().trim().max(80).optional().nullable(),
  modelName: z.string().trim().max(80).optional().nullable(),
  serialNumber: z
    .string()
    .trim()
    .max(120)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  imeiOrMac: z
    .string()
    .trim()
    .max(80)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  ownershipType: assetOwnershipTypeSchema.default("comodato"),
  status: assetStatusSchema.default("installed"),
  stockLocationId: optionalUuid,
  clientId: optionalUuid,
  addressId: optionalUuid,
  contractId: optionalUuid,
  installedAt: optionalYmd,
  warrantyEndsAt: optionalYmd,
  notes: z.string().trim().max(2000).optional().nullable(),
});

export type AssetUnitInput = z.infer<typeof assetUnitSchema>;

export type AssetUnitFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: boolean;
  id?: string;
};

export type AssetUnitListQuery = {
  q: string;
  ownershipType: "all" | AssetOwnershipType;
  status: "all" | AssetStatus;
  clientId?: string;
};

export function parseAssetUnitListQuery(
  raw: Record<string, string | string[] | undefined>,
): AssetUnitListQuery {
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const ownershipParsed = assetOwnershipTypeSchema.safeParse(raw.ownershipType);
  const statusParsed = assetStatusSchema.safeParse(raw.status);
  const clientId =
    typeof raw.clientId === "string" && z.uuid().safeParse(raw.clientId).success
      ? raw.clientId
      : undefined;

  return {
    q,
    ownershipType: ownershipParsed.success ? ownershipParsed.data : "all",
    status: statusParsed.success ? statusParsed.data : "all",
    clientId,
  };
}
