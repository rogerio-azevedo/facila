import { redirect } from "next/navigation";

import { AccountSettingsForm } from "@/components/account/account-settings-form";
import { PageHeader } from "@/components/page-header";
import { listActiveMembershipsWithCompaniesByUserId } from "@/server/dal/company-members";
import { getCurrentContext } from "@/server/dal/context";
import { getUserById } from "@/server/dal/users";

export default async function AccountPage() {
  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect("/login");
  }

  const [user, memberships] = await Promise.all([
    getUserById(ctx.userId),
    listActiveMembershipsWithCompaniesByUserId(ctx.userId),
  ]);

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Minha conta"
        description="Gerencie seu nome, sua senha pessoal e acompanhe as empresas vinculadas ao seu acesso."
      />
      <AccountSettingsForm
        user={{
          name: user.name ?? "",
          email: user.email,
          hasPassword: Boolean(user.passwordHash),
        }}
        memberships={memberships.map((m) => ({
          companyId: m.companyId,
          companyName: m.companyName,
          role: m.role,
        }))}
      />
    </div>
  );
}
