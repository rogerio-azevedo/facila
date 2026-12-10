import { redirect } from "next/navigation";

import { SelectCompanyPanel } from "@/components/auth/select-company-panel";
import { auth } from "@/server/auth";
import { getCompanyById } from "@/server/dal/companies";
import { listActiveMembershipsWithCompaniesByUserId } from "@/server/dal/company-members";

export default async function SelectCompanyPage() {
  const session = await auth();
  if (!session?.user?.id || session.user.accessInvalidated) {
    redirect("/login?reason=session-expired");
  }

  if (session.user.platformRole === "super_admin" && !session.user.isActingAs) {
    redirect("/platform/companies");
  }

  const [activeCompanies, suspendedCompany] = await Promise.all([
    listActiveMembershipsWithCompaniesByUserId(session.user.id),
    session.user.suspendedCompanyId
      ? getCompanyById(session.user.suspendedCompanyId)
      : Promise.resolve(null),
  ]);

  return (
    <SelectCompanyPanel
      userName={session.user.name ?? "Usuário"}
      userEmail={session.user.email ?? ""}
      suspendedCompanyName={
        suspendedCompany?.name ?? (session.user.suspendedCompanyId ? "empresa anterior" : null)
      }
      activeCompanies={activeCompanies.map((c) => ({
        companyId: c.companyId,
        companyName: c.companyName,
        role: c.role,
      }))}
    />
  );
}
