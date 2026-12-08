import Link from "next/link";
import { FileTextIcon } from "lucide-react";

import { ClientContractsMenu } from "@/components/clients/client-contracts-menu";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format-currency";
import { formatDocument, formatPhone } from "@/lib/format-document";
import { appendReturnTo } from "@/lib/return-to";
import type { ActiveContractPreview } from "@/server/dal/contracts";

export type ClientTableRow = {
  id: string;
  name: string;
  document: string;
  personType: "individual" | "organization";
  phone: string | null;
  city: string | null;
  state: string | null;
  activeContracts: number;
  monthlyAmount: string;
  contracts: ActiveContractPreview[];
};

type ClientsTableProps = {
  rows: ClientTableRow[];
  currentListHref?: string;
};

export function ClientsTable({ rows, currentListHref = "/clients" }: ClientsTableProps) {
  const clientReturnTo = currentListHref !== "/clients" ? currentListHref : undefined;

  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Nome
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Documento
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Telefone
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Cidade/UF
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Contratos
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Valor mensal
            </TableHead>
            <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ações
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                Nenhum cliente encontrado
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="py-2 font-medium">{row.name}</TableCell>
                <TableCell className="py-2">
                  {formatDocument(row.document, row.personType)}
                </TableCell>
                <TableCell className="py-2">
                  {row.phone ? formatPhone(row.phone) : "-"}
                </TableCell>
                <TableCell className="py-2">
                  {row.city && row.state ? `${row.city}/${row.state}` : "-"}
                </TableCell>
                <TableCell className="py-2">
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums">{row.activeContracts}</span>
                    {row.contracts.length === 1 ? (
                      <Button
                        variant="outline"
                        size="xs"
                        asChild
                        title={`Ver contrato: ${row.contracts[0]!.name}`}
                      >
                        <Link
                          href={appendReturnTo(
                            `/contracts/${row.contracts[0]!.id}`,
                            currentListHref,
                          )}
                          aria-label={`Ver contrato ${row.contracts[0]!.name} de ${row.name}`}
                        >
                          <FileTextIcon aria-hidden="true" />
                          Ver
                        </Link>
                      </Button>
                    ) : row.contracts.length > 1 ? (
                      <ClientContractsMenu
                        clientName={row.name}
                        contracts={row.contracts}
                        returnTo={currentListHref}
                      />
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="py-2 tabular-nums">
                  {formatCurrency(row.monthlyAmount)}
                </TableCell>
                <TableCell className="py-2 text-right">
                  <Button asChild size="sm">
                    <Link href={appendReturnTo(`/clients/${row.id}`, clientReturnTo)}>Abrir</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
