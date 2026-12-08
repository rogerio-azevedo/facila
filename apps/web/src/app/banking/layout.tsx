import { CompanyRouteShell } from "@/components/company-route-shell";

export default function BankingLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
