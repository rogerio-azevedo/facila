import { z } from "zod";

import { companyMemberRoleSchema } from "./company-members";

export const createCompanyInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "E-mail inválido" })),
  /** Papel obrigatório e explícito — nunca faz fallback automático para Membro legado. */
  role: companyMemberRoleSchema,
  companyId: z.uuid().optional(),
});

export const resendCompanyInvitationSchema = z.object({
  invitationId: z.uuid(),
  role: companyMemberRoleSchema.optional(),
});

export const acceptCompanyInvitationSchema = z.object({
  token: z.string().trim().min(16, { message: "Token de convite inválido" }),
  name: z
    .string()
    .trim()
    .min(2, { message: "O nome deve ter ao menos 2 caracteres" })
    .max(100)
    .optional(),
  password: z
    .string()
    .min(1, { message: "Informe sua senha" })
    .max(128)
    .optional(),
});

export const revokeCompanyInvitationSchema = z.object({
  invitationId: z.uuid(),
});

export type CreateCompanyInvitationInput = z.infer<typeof createCompanyInvitationSchema>;
export type ResendCompanyInvitationInput = z.infer<typeof resendCompanyInvitationSchema>;
export type AcceptCompanyInvitationInput = z.infer<typeof acceptCompanyInvitationSchema>;
export type RevokeCompanyInvitationInput = z.infer<typeof revokeCompanyInvitationSchema>;
