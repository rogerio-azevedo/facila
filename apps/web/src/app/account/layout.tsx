import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { getSidebarDefaultOpen, SIDEBAR_COOKIE_NAME } from "@/lib/sidebar-preference";
import { auth } from "@/server/auth";
import { getCompanyById } from "@/server/dal/companies";
import { listActiveMembershipsWithCompaniesByUserId } from "@/server/dal/company-members";
import { getCurrentContext } from "@/server/dal/context";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const [session, cookieStore] = await Promise.all([auth(), cookies()]);
  if (!session?.user?.id || session.user.accessInvalidated) {
    redirect("/login?reason=session-expired");
  }

  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect(session.user.suspendedCompanyId ? "/select-company" : "/login");
  }

  if (ctx.kind === "platform") {
    return (
      <AppShell
        context={{ kind: "platform", label: "Plataforma", isActingAs: false }}
        defaultOpen={getSidebarDefaultOpen(cookieStore.get(SIDEBAR_COOKIE_NAME)?.value)}
        user={{
          name: session.user.name ?? "Super admin",
          email: session.user.email ?? "",
          image: session.user.image,
        }}
      >
        {children}
      </AppShell>
    );
  }

  const [company, activeMemberships] = await Promise.all([
    getCompanyById(ctx.companyId),
    ctx.isActingAs ? Promise.resolve([]) : listActiveMembershipsWithCompaniesByUserId(ctx.userId),
  ]);

  return (
    <AppShell
      context={{
        kind: "company",
        companyId: ctx.companyId,
        label: company?.name ?? "Área da empresa",
        isActingAs: ctx.isActingAs,
        role: ctx.role,
        availableCompanies: activeMemberships.map((m) => ({
          companyId: m.companyId,
          companyName: m.companyName,
          role: m.role,
        })),
      }}
      defaultOpen={getSidebarDefaultOpen(cookieStore.get(SIDEBAR_COOKIE_NAME)?.value)}
      user={{
        name: session.user.name ?? "Usuário",
        email: session.user.email ?? "",
        image: session.user.image,
      }}
    >
      {children}
    </AppShell>
  );
}
