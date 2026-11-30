import Link from "next/link";

import {
  ContractsTable,
  type ContractTableRow,
} from "@/components/contracts/contracts-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type ClientContractsSectionProps = {
  clientId: string;
  contracts: ContractTableRow[];
};

export function ClientContractsSection({ clientId, contracts }: ClientContractsSectionProps) {
  const rows = contracts.map((contract) => ({
    ...contract,
    clientName: undefined,
  }));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>Contratos</CardTitle>
        <Button asChild size="sm">
          <Link href={`/contracts/new?clientId=${clientId}`}>Novo contrato</Link>
        </Button>
      </CardHeader>
      <CardContent>
        <ContractsTable rows={rows} />
      </CardContent>
    </Card>
  );
}
