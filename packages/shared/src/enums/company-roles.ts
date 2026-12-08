import { z } from "zod";

export const COMPANY_ROLES = ["admin", "member", "technician"] as const;
export type CompanyRole = (typeof COMPANY_ROLES)[number];
export const companyRoleSchema = z.enum(COMPANY_ROLES);

export const BACKOFFICE_COMPANY_ROLES = ["admin", "member"] as const;
export type BackofficeCompanyRole = (typeof BACKOFFICE_COMPANY_ROLES)[number];
