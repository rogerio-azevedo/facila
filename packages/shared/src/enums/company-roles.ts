import { z } from "zod";

export const COMPANY_ROLES = ["admin", "member", "sales", "technician"] as const;
export type CompanyRole = (typeof COMPANY_ROLES)[number];
export const companyRoleSchema = z.enum(COMPANY_ROLES);

export const BACKOFFICE_COMPANY_ROLES = ["admin", "member"] as const;
export type BackofficeCompanyRole = (typeof BACKOFFICE_COMPANY_ROLES)[number];

export const COMPANY_ROLE_LABELS: Record<CompanyRole, string> = {
  admin: "Administrador",
  member: "Membro",
  sales: "Vendedor",
  technician: "Técnico",
};
