import Link from "next/link";

import { AccountsReceivableTable } from "@/components/accounts-receivable/accounts-receivable-table";
import type { AccountReceivableTableRow } from "@/components/accounts-receivable/accounts-receivable-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { appendReturnTo } from "@/lib/return-to";

type ClientAccountsReceivableSectionProps = {
  clientId: string;
  receivables: AccountReceivableTableRow[];
  returnTo?: string;
};

export function ClientAccountsReceivableSection({
  clientId,
  receivables,
  returnTo,
}: ClientAccountsReceivableSectionProps) {
  const effectiveReturnTo = returnTo ?? `/clients/${clientId}`;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>Contas a receber</CardTitle>
        <Button asChild size="sm">
          <Link href={appendReturnTo(`/accounts-receivable/new?clientId=${clientId}`, effectiveReturnTo)}>
            Nova conta
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <AccountsReceivableTable rows={receivables} returnTo={effectiveReturnTo} />
      </CardContent>
    </Card>
  );
}
