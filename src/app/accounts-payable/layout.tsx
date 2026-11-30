import { CompanyRouteShell } from "@/components/company-route-shell";

export default function AccountsPayableLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <CompanyRouteShell>{children}</CompanyRouteShell>;
}
