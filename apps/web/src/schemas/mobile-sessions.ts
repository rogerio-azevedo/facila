import { z } from "zod";

export const mobilePlatformSchema = z.enum(["ios", "android", "web"]);

export const mobileLoginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
  companyId: z.uuid().optional().nullable(),
  deviceName: z.string().trim().max(120).optional().nullable(),
  platform: mobilePlatformSchema.default("android"),
  appVersion: z.string().trim().max(40).optional().nullable(),
  expoPushToken: z.string().trim().max(255).optional().nullable(),
});

export const mobileRefreshSchema = z.object({
  refreshToken: z.string().trim().min(20, "Refresh token inválido."),
  companyId: z.uuid().optional().nullable(),
  deviceName: z.string().trim().max(120).optional().nullable(),
  appVersion: z.string().trim().max(40).optional().nullable(),
  expoPushToken: z.string().trim().max(255).optional().nullable(),
});

export const mobileLogoutSchema = z.object({
  refreshToken: z.string().trim().min(20).optional().nullable(),
});

export type MobileLoginInput = z.infer<typeof mobileLoginSchema>;
export type MobileRefreshInput = z.infer<typeof mobileRefreshSchema>;
