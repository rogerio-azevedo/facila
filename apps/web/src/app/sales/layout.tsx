import { CompanyRouteShell } from "@/components/company-route-shell";

export default function SalesLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
