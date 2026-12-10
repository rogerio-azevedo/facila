import { PlatformCompaniesPanel } from "@/components/platform/companies-panel";
import type { PlatformCompanyRow } from "@/components/platform/types";
import { countAccountsReceivableByCompany } from "@/server/dal/accounts-receivable";
import { countClientsByCompany } from "@/server/dal/clients";
import { listAllCompanies } from "@/server/dal/companies";
import { countPendingInvitationsByCompany } from "@/server/dal/company-invitations";
import { countMembersByCompany } from "@/server/dal/company-members";
import { countContractsByCompany } from "@/server/dal/contracts";
import { countServiceInvoicesByCompany } from "@/server/dal/service-invoices";
import { requirePlatformPagePermission } from "@/server/policies/page-guard";

export default async function PlatformCompaniesPage() {
  await requirePlatformPagePermission("platform:companies");

  const [
    companies,
    membersCounts,
    pendingInvitesCounts,
    clientsCounts,
    contractsCounts,
    receivablesCounts,
    serviceInvoicesCounts,
  ] = await Promise.all([
    listAllCompanies(),
    countMembersByCompany(),
    countPendingInvitationsByCompany(),
    countClientsByCompany(),
    countContractsByCompany(),
    countAccountsReceivableByCompany(),
    countServiceInvoicesByCompany(),
  ]);

  const rows: PlatformCompanyRow[] = companies.map((company) => ({
    id: company.id,
    name: company.name,
    slug: company.slug,
    legalName: company.legalName,
    document: company.document,
    email: company.email,
    phone: company.phone,
    logoUrl: company.logoUrl,
    createdAt: company.createdAt.toISOString(),
    membersCount: membersCounts.get(company.id) ?? 0,
    pendingInvitesCount: pendingInvitesCounts.get(company.id) ?? 0,
    clientsCount: clientsCounts.get(company.id) ?? 0,
    contractsCount: contractsCounts.get(company.id) ?? 0,
    receivablesCount: receivablesCounts.get(company.id) ?? 0,
    serviceInvoicesCount: serviceInvoicesCounts.get(company.id) ?? 0,
  }));

  return <PlatformCompaniesPanel companies={rows} />;
}
