import { CompanyRouteShell } from "@/components/company-route-shell";

export default function UsersLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
