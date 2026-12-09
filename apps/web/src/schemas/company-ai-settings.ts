import { z } from "zod";

export const aiBillingModeSchema = z.enum(["platform_included", "byok"]);

export const geminiModelOptions = [
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

export const companyAiSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  voiceCloseEnabled: z.boolean().default(true),
  mode: aiBillingModeSchema.default("platform_included"),
  model: z.enum(geminiModelOptions).default("gemini-2.5-flash-lite"),
  apiKey: z.string().trim().max(256).optional().nullable(),
  clearApiKey: z.boolean().optional().default(false),
});

export type CompanyAiSettingsInput = z.infer<typeof companyAiSettingsSchema>;
