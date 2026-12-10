import { z } from "zod";

export const serviceCatalogStatusSchema = z.enum(["active", "inactive"]);
export const serviceCatalogUnitSchema = z.enum(["HR", "UN", "VISITA", "PONTO"]);

export const serviceCatalogUnitLabels = {
  HR: "Hora (HR)",
  UN: "Unidade (UN)",
  VISITA: "Visita",
  PONTO: "Ponto",
} as const;

export const serviceCatalogSchema = z.object({
  code: z.string().trim().min(1, "Código é obrigatório").max(48),
  name: z.string().trim().min(2, "Nome é obrigatório").max(140),
  description: z.string().trim().max(2000).optional().nullable(),
  unit: serviceCatalogUnitSchema.default("VISITA"),
  unitPrice: z.coerce.number().min(0, "Preço inválido"),
  estimatedCost: z.coerce.number().min(0, "Custo estimado inválido").default(0),
  estimatedDurationMinutes: z.coerce.number().int().min(5).max(14400).default(60),
  issuerServiceProfileId: z
    .union([z.literal(""), z.null(), z.uuid()])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  defaultCategoryId: z
    .union([z.literal(""), z.null(), z.uuid()])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  status: serviceCatalogStatusSchema.default("active"),
});

export type ServiceCatalogInput = z.infer<typeof serviceCatalogSchema>;

export type ServiceCatalogFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: boolean;
  id?: string;
};

export type ServiceCatalogListQuery = {
  q: string;
  status: "all" | "active" | "inactive";
};

export function parseServiceCatalogListQuery(
  raw: Record<string, string | string[] | undefined>,
): ServiceCatalogListQuery {
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const status =
    raw.status === "active" || raw.status === "inactive" ? raw.status : "all";
  return { q, status };
}
