"use client";

import Link from "next/link";
import { ChevronDownIcon, FileTextIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency } from "@/lib/format-currency";
import { appendReturnTo } from "@/lib/return-to";
import { BILLING_CYCLE_LABELS } from "@/schemas/contracts";
import type { ActiveContractPreview } from "@/server/dal/contracts";

type ClientContractsMenuProps = {
  clientName: string;
  contracts: ActiveContractPreview[];
  returnTo: string;
};

export function ClientContractsMenu({
  clientName,
  contracts,
  returnTo,
}: ClientContractsMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Ver ${contracts.length} contratos ativos de ${clientName}`}
        >
          <FileTextIcon aria-hidden="true" />
          Ver
          <ChevronDownIcon className="size-3 opacity-70" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Contratos ativos ({contracts.length})</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {contracts.map((contract) => (
          <DropdownMenuItem key={contract.id} asChild>
            <Link
              href={appendReturnTo(`/contracts/${contract.id}`, returnTo)}
              className="flex cursor-pointer items-center justify-between gap-2 py-1.5"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-foreground">{contract.name}</p>
                <p className="text-xs text-muted-foreground">
                  {BILLING_CYCLE_LABELS[contract.billingCycle]} · Dia {contract.dueDay}
                </p>
              </div>
              <span className="shrink-0 text-xs font-medium tabular-nums text-foreground">
                {formatCurrency(contract.amount)}
              </span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
