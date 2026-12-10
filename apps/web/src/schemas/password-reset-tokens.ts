import { z } from "zod";

import { strongPasswordSchema } from "./users";

export const requestPasswordResetSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Informe um e-mail válido" })),
});

export const requestMemberPasswordResetSchema = z.object({
  memberId: z.uuid(),
});

export const resetPasswordWithTokenSchema = z
  .object({
    token: z.string().trim().min(16, { error: "Link de recuperação inválido" }),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, { error: "Confirme a nova senha" }),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  });

export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;
export type RequestMemberPasswordResetInput = z.infer<typeof requestMemberPasswordResetSchema>;
export type ResetPasswordWithTokenInput = z.infer<typeof resetPasswordWithTokenSchema>;
