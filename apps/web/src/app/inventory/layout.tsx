import { CompanyRouteShell } from "@/components/company-route-shell";

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
