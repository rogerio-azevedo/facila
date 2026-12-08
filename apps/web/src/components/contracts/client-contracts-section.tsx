import Link from "next/link";

import {
  ContractsTable,
  type ContractTableRow,
} from "@/components/contracts/contracts-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { appendReturnTo } from "@/lib/return-to";

type ClientContractsSectionProps = {
  clientId: string;
  contracts: ContractTableRow[];
  returnTo?: string;
};

export function ClientContractsSection({
  clientId,
  contracts,
  returnTo,
}: ClientContractsSectionProps) {
  const effectiveReturnTo = returnTo ?? `/clients/${clientId}`;
  const rows = contracts.map((contract) => ({
    ...contract,
    clientName: undefined,
  }));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>Contratos</CardTitle>
        <Button asChild size="sm">
          <Link href={appendReturnTo(`/contracts/new?clientId=${clientId}`, effectiveReturnTo)}>
            Novo contrato
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <ContractsTable rows={rows} returnTo={effectiveReturnTo} />
      </CardContent>
    </Card>
  );
}
