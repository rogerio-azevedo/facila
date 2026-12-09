import { z } from "zod";

export const crmGeocodeStatusSchema = z.enum([
  "pending",
  "resolved",
  "approximate",
  "failed",
  "manual",
]);

export const crmLocationSchema = z.object({
  accountId: z.uuid(),
  label: z.string().trim().min(1).max(80).default("Visita"),
  street: z.string().trim().max(180).optional().nullable(),
  number: z.string().trim().max(32).optional().nullable(),
  complement: z.string().trim().max(120).optional().nullable(),
  neighborhood: z.string().trim().max(120).optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  state: z.string().trim().max(4).optional().nullable(),
  postalCode: z.string().trim().max(16).optional().nullable(),
  codMunicipioIbge: z.string().trim().max(16).optional().nullable(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  geocodeStatus: crmGeocodeStatusSchema.default("pending"),
  isPrimary: z.boolean().default(true),
});

export type CrmLocationInput = z.infer<typeof crmLocationSchema>;
