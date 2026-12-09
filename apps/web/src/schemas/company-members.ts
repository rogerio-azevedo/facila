import { companyRoleSchema, type CompanyRole } from "@facila/shared";
import { z } from "zod";

export const companyMemberRoleSchema = companyRoleSchema;

export const companyRoleLabels: Record<CompanyRole, string> = {
  admin: "Administrador",
  member: "Membro",
  sales: "Vendedor",
  technician: "Técnico",
};

export const companyMemberSchema = z.object({
  companyId: z.uuid(),
  userId: z.string().min(1),
  role: companyMemberRoleSchema.default("member"),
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

export const removeCompanyMemberSchema = z.object({
  memberId: z.uuid(),
});

export type UpdateCompanyMemberRoleInput = z.infer<typeof updateCompanyMemberRoleSchema>;
export type UpdateCompanyMemberOperationalInput = z.infer<
  typeof updateCompanyMemberOperationalSchema
>;
export type RemoveCompanyMemberInput = z.infer<typeof removeCompanyMemberSchema>;
