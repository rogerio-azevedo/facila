import { redirect } from "next/navigation";

import { ServiceOrdersAnalyticsWorkspace } from "@/components/service-orders/service-orders-analytics-workspace";
import { requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";
import { loadCompanyServiceOrdersAnalytics } from "@/server/service-orders/analytics";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ServiceOrdersAnalyticsPage({ searchParams }: Props) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:read")) {
    redirect("/field");
  }

  const sp = await searchParams;
  const rawDays = Array.isArray(sp.days) ? sp.days[0] : sp.days;
  const parsedDays = Number(rawDays ?? 90);
  const periodDays = [30, 90, 180, 365].includes(parsedDays) ? parsedDays : 90;

  const summary = await loadCompanyServiceOrdersAnalytics(periodDays);

  return <ServiceOrdersAnalyticsWorkspace summary={summary} />;
}
