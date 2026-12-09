import type { CompanyRole } from "@facila/shared";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    platformRole?: "user" | "super_admin";
    activeCompanyId?: string | null;
    companyRole?: CompanyRole | null;
    isActingAs?: boolean;
    tokenVersion?: number;
    suspendedCompanyId?: string | null;
  }

  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
      platformRole: "user" | "super_admin";
      activeCompanyId: string | null;
      companyRole: CompanyRole | null;
      isActingAs: boolean;
      suspendedCompanyId?: string | null;
      accessInvalidated?: boolean;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    platformRole?: "user" | "super_admin";
    activeCompanyId?: string | null;
    companyRole?: CompanyRole | null;
    isActingAs?: boolean;
    tokenVersion?: number;
    suspendedCompanyId?: string | null;
    accessInvalidated?: boolean;
  }
}

export {};
