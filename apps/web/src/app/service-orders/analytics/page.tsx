import { ServiceOrdersAnalyticsWorkspace } from "@/components/service-orders/service-orders-analytics-workspace";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";
import { loadCompanyServiceOrdersAnalytics } from "@/server/service-orders/analytics";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ServiceOrdersAnalyticsPage({ searchParams }: Props) {
  await requireCompanyPagePermission("service-orders:read");

  const sp = await searchParams;
  const rawDays = Array.isArray(sp.days) ? sp.days[0] : sp.days;
  const parsedDays = Number(rawDays ?? 90);
  const periodDays = [30, 90, 180, 365].includes(parsedDays) ? parsedDays : 90;

  const summary = await loadCompanyServiceOrdersAnalytics(periodDays);

  return <ServiceOrdersAnalyticsWorkspace summary={summary} />;
}
