import { z } from "zod";

export const strongPasswordSchema = z
  .string()
  .min(8, { error: "Senha deve ter ao menos 8 caracteres" })
  .max(128, { error: "Senha muito longa" })
  .regex(/[a-zA-Z]/, { error: "Senha deve conter letras" })
  .regex(/[0-9]/, { error: "Senha deve conter números" });

export const userSchema = z.object({
  name: z.string().min(2, { error: "Nome deve ter ao menos 2 caracteres" }).max(100).trim(),
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "E-mail inválido" })),
  password: strongPasswordSchema,
});

export type UserInput = z.infer<typeof userSchema>;

/**
 * Atualização do próprio perfil global pelo titular da conta.
 * Administradores de empresa NÃO podem alterar nome nem senha global de terceiros.
 */
export const updateOwnProfileSchema = z.object({
  name: z.string().trim().min(2, { error: "Nome deve ter ao menos 2 caracteres" }).max(100),
});

export const changeOwnPasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { error: "Informe sua senha atual" }).optional(),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, { error: "Confirme a nova senha" }),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "As senhas não coincidem.",
    path: ["confirmPassword"],
  });

export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;
export type ChangeOwnPasswordInput = z.infer<typeof changeOwnPasswordSchema>;
