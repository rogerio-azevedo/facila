import { CompanyRouteShell } from "@/components/company-route-shell";

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
