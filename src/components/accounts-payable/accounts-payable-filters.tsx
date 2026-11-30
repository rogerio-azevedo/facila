"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildAccountsPayableListHref } from "@/lib/accounts-payable-list-url";
import {
  ACCOUNT_PAYABLE_STATUS_OPTIONS,
  type AccountPayableListQuery,
} from "@/schemas/accounts-payable";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { SupplierOption } from "@/server/dal/suppliers";

type AccountsPayableFiltersProps = {
  query: AccountPayableListQuery;
  suppliers: SupplierOption[];
  expenseCategories: FinancialCategoryOption[];
};

export function AccountsPayableFilters({
  query,
  suppliers,
  expenseCategories,
}: AccountsPayableFiltersProps) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);

  useEffect(() => {
    const timeout = setTimeout(() => {
      const trimmed = search.trim();
      if (trimmed === query.q) return;

      router.replace(
        buildAccountsPayableListHref({
          ...query,
          q: trimmed,
          page: 1,
        }),
      );
    }, 300);

    return () => clearTimeout(timeout);
  }, [search, query, router]);

  const hasFilters = Boolean(
    query.q || query.status || query.supplierId || query.categoryId || query.dueMonth,
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 md:flex-row md:flex-wrap md:items-center">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar por descrição, fornecedor ou documento"
        className="md:max-w-xs"
      />

      <Input
        type="month"
        value={query.dueMonth ?? ""}
        onChange={(event) => {
          router.replace(
            buildAccountsPayableListHref({
              ...query,
              dueMonth: event.target.value || undefined,
              page: 1,
            }),
          );
        }}
        className="md:w-[170px]"
        aria-label="Mês de vencimento"
      />

      <Select
        value={query.status ?? "all"}
        onValueChange={(value) => {
          router.replace(
            buildAccountsPayableListHref({
              ...query,
              status:
                value === "all"
                  ? undefined
                  : (value as AccountPayableListQuery["status"]),
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[175px]">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos os status</SelectItem>
          {ACCOUNT_PAYABLE_STATUS_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={query.categoryId ?? "all"}
        onValueChange={(value) => {
          router.replace(
            buildAccountsPayableListHref({
              ...query,
              categoryId: value === "all" ? undefined : value,
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[200px]">
          <SelectValue placeholder="Categoria DRE" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todas as categorias</SelectItem>
          {expenseCategories.map((cat) => (
            <SelectItem key={cat.id} value={cat.id}>
              {cat.code ? `${cat.code} · ` : ""}
              {cat.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={query.supplierId ?? "all"}
        onValueChange={(value) => {
          router.replace(
            buildAccountsPayableListHref({
              ...query,
              supplierId: value === "all" ? undefined : value,
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[190px]">
          <SelectValue placeholder="Fornecedor" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos os fornecedores</SelectItem>
          {suppliers.map((sup) => (
            <SelectItem key={sup.id} value={sup.id}>
              {sup.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {hasFilters ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => router.replace("/accounts-payable")}
        >
          <XIcon className="mr-1 size-4" />
          Limpar
        </Button>
      ) : null}
    </div>
  );
}
