export type PlatformCompanyRow = {
  id: string;
  name: string;
  slug: string;
  legalName: string | null;
  document: string | null;
  email: string | null;
  phone: string | null;
  logoUrl: string | null;
  createdAt: string;
  membersCount: number;
  pendingInvitesCount: number;
  clientsCount: number;
  contractsCount: number;
  receivablesCount: number;
  serviceInvoicesCount: number;
};

export function hasCompanyActivity(company: PlatformCompanyRow): boolean {
  return (
    company.clientsCount > 0 ||
    company.contractsCount > 0 ||
    company.receivablesCount > 0 ||
    company.serviceInvoicesCount > 0
  );
}
