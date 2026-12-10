import { CompanyRouteShell } from "@/components/company-route-shell";

export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
