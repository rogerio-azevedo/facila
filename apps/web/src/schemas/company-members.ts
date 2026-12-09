import { companyRoleSchema, type CompanyRole } from "@facila/shared";
import { z } from "zod";

export const companyMemberRoleSchema = companyRoleSchema;
export const companyMemberStatusSchema = z.enum(["active", "suspended"]);

export const companyRoleLabels: Record<CompanyRole, string> = {
  admin: "Administrador",
  member: "Membro (legado)",
  sales: "Vendedor",
  technician: "Técnico",
};

export const companyRoleDescriptions: Record<CompanyRole, string> = {
  sales:
    "CRM, propostas comerciais, carteira própria, clientes (consulta) e abertura de OS ou rascunho de pedido. Sem acesso financeiro ou fiscal.",
  technician:
    "Operação em campo (Meu Dia, aplicativo mobile e OS atribuídas) e indicação de leads.",
  admin:
    "Gestão completa da empresa, equipe, convites, certificados digitais e credenciais bancárias.",
  member:
    "Perfil legado com acesso amplo ao backoffice (financeiro, fiscal, estoque, OS e gestão da equipe CRM). Evite para novos acessos restritos.",
};

export const companyMemberSchema = z.object({
  companyId: z.uuid(),
  userId: z.string().min(1),
  /** Papel obrigatório e explícito — sem fallback implícito para Membro legado. */
  role: companyMemberRoleSchema,
  phone: z.string().trim().max(40).optional().nullable(),
  hourlyCost: z.coerce.number().min(0).max(999999).optional().nullable(),
  isActiveFieldTech: z.boolean().optional(),
});

export type CompanyMemberInput = z.infer<typeof companyMemberSchema>;

export const updateCompanyMemberRoleSchema = z.object({
  memberId: z.uuid(),
  role: companyMemberRoleSchema,
});

export const updateCompanyMemberOperationalSchema = z.object({
  memberId: z.uuid(),
  phone: z.string().trim().max(40).optional().nullable(),
  hourlyCost: z
    .union([z.literal(""), z.null(), z.coerce.number().min(0).max(999999)])
    .optional(),
  isActiveFieldTech: z.boolean().optional(),
});

export const suspendCompanyMemberSchema = z.object({
  memberId: z.uuid(),
  reason: z.string().trim().max(300).optional().nullable(),
});

export const reactivateCompanyMemberSchema = z.object({
  memberId: z.uuid(),
});

export const removeCompanyMemberSchema = z.object({
  memberId: z.uuid(),
});

export const companyMemberListFilterSchema = z.object({
  q: z.string().trim().max(120).default(""),
  role: z.union([z.literal("all"), companyMemberRoleSchema]).default("all"),
  status: z.enum(["all", "active", "suspended"]).default("active"),
});

export type UpdateCompanyMemberRoleInput = z.infer<typeof updateCompanyMemberRoleSchema>;
export type UpdateCompanyMemberOperationalInput = z.infer<
  typeof updateCompanyMemberOperationalSchema
>;
export type SuspendCompanyMemberInput = z.infer<typeof suspendCompanyMemberSchema>;
export type ReactivateCompanyMemberInput = z.infer<typeof reactivateCompanyMemberSchema>;
export type RemoveCompanyMemberInput = z.infer<typeof removeCompanyMemberSchema>;
export type CompanyMemberListFilter = z.infer<typeof companyMemberListFilterSchema>;
