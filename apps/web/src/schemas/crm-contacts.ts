import { z } from "zod";

export const crmContactSchema = z.object({
  accountId: z.uuid(),
  name: z.string().trim().min(2, "Informe o nome do contato.").max(140),
  roleTitle: z.string().trim().max(100).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("E-mail inválido.")
    .max(255)
    .optional()
    .nullable()
    .or(z.literal("")),
  isPrimary: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export type CrmContactInput = z.infer<typeof crmContactSchema>;
