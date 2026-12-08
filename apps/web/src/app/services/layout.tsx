import { CompanyRouteShell } from "@/components/company-route-shell";

export default function ServicesLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
