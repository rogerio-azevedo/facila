import Link from "next/link";
import { Plus } from "lucide-react";

import { BatchBillingPanel } from "@/components/billing/batch-billing-panel";
import { BillingPipelineSteps } from "@/components/billing/billing-pipeline-steps";
import { BillingRunsHistory } from "@/components/billing/billing-runs-history";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { formatCompetenceMonth } from "@/lib/billing";
import { getBatchBillingPreview } from "@/modules/billing/preview";
import { listBillingRuns } from "@/server/dal/billing-runs";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type BillingPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function BillingPage({ searchParams }: BillingPageProps) {
  await requireCompanyPagePermission("billing-runs:read");
  const params = await searchParams;
  const competenceMonth =
    typeof params.competenceMonth === "string" && /^\d{4}-\d{2}$/.test(params.competenceMonth)
      ? params.competenceMonth
      : formatCompetenceMonth(new Date());

  const parsedDueDay =
    typeof params.dueDay === "string" && /^\d{1,2}$/.test(params.dueDay)
      ? Number(params.dueDay)
      : undefined;
  const dueDay =
    parsedDueDay && parsedDueDay >= 1 && parsedDueDay <= 31 ? parsedDueDay : undefined;

  const onlyBatchEnabledClients = params.onlyBatchEnabled !== "false";

  const [preview, runs] = await Promise.all([
    getBatchBillingPreview(competenceMonth, {
      dueDay,
      onlyBatchEnabledClients,
    }),
    listBillingRuns(10),
  ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Central de faturamento em lote"
        description="Gere cobranças de contratos respeitando ciclos, vigência, renovação automática e validações pré-voo."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/accounts-receivable">Contas a receber</Link>
            </Button>
            <Button asChild>
              <Link href="/accounts-receivable/new">
                <Plus className="mr-1.5 size-4" />
                Faturamento avulso
              </Link>
            </Button>
          </div>
        }
      />

      <BillingPipelineSteps activeStep={1} />

      <BatchBillingPanel
        key={`${competenceMonth}-${dueDay ?? "all"}-${onlyBatchEnabledClients}`}
        initialCompetenceMonth={competenceMonth}
        initialDueDay={dueDay}
        initialOnlyBatchEnabled={onlyBatchEnabledClients}
        availableDueDays={preview.availableDueDays}
        initialPreview={{
          items: preview.items,
          readyCount: preview.readyCount,
          readyTotalAmount: preview.readyTotalAmount,
          warningCount: preview.warningCount,
        }}
      />

      <section className="space-y-2">
        <h2 className="text-sm font-medium text-muted-foreground">Histórico recente</h2>
        <BillingRunsHistory runs={runs} />
      </section>
    </div>
  );
}
