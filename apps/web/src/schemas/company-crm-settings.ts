import { z } from "zod";

export const companyCrmSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  allowSalesCreateClient: z.boolean().default(true),
  allowSalesViewTeamAnalytics: z.boolean().default(false),
  defaultFirstResponseSlaMinutes: z.coerce.number().int().min(5).max(10080).default(120),
  inactiveClientDays: z.coerce.number().int().min(7).max(730).default(90),
  proposalValidDaysDefault: z.coerce.number().int().min(1).max(180).default(7),
  whatsappDefaultTemplate: z.string().trim().min(5).max(1000),
  proposalTermsDefault: z.string().trim().max(4000).optional().nullable(),
  timezone: z.string().trim().min(3).max(64).default("America/Sao_Paulo"),
});

export type CompanyCrmSettingsInput = z.infer<typeof companyCrmSettingsSchema>;
