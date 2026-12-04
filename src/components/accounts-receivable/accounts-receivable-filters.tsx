"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { buildAccountsReceivableListHref } from "@/lib/accounts-receivable-list-url";
import {
  ACCOUNT_RECEIVABLE_ORIGIN_OPTIONS,
  ACCOUNT_RECEIVABLE_STATUS_OPTIONS,
  type AccountReceivableListQuery,
} from "@/schemas/accounts-receivable";

type AccountsReceivableFiltersProps = {
  query: AccountReceivableListQuery;
  issuers?: Array<{ id: string; label: string }>;
};

export function AccountsReceivableFilters({
  query,
  issuers = [],
}: AccountsReceivableFiltersProps) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);

  useEffect(() => {
    const timeout = setTimeout(() => {
      const trimmed = search.trim();

      if (trimmed === query.q) {
        return;
      }

      router.replace(
        buildAccountsReceivableListHref({
          ...query,
          q: trimmed,
          page: 1,
        }),
      );
    }, 300);

    return () => clearTimeout(timeout);
  }, [search, query, router]);

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 md:flex-row md:flex-wrap md:items-center">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Buscar por descrição ou contrato"
        className="md:max-w-sm"
      />

      <Input
        type="month"
        value={query.competenceMonth ?? ""}
        onChange={(event) => {
          router.replace(
            buildAccountsReceivableListHref({
              ...query,
              competenceMonth: event.target.value || undefined,
              page: 1,
            }),
          );
        }}
        className="md:w-[175px]"
      />

      <Select
        value={query.status ?? "all"}
        onValueChange={(value) => {
          const status =
            value === "all"
              ? undefined
              : (value as AccountReceivableListQuery["status"]);

          router.replace(
            buildAccountsReceivableListHref({
              ...query,
              status,
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[180px]">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos os status</SelectItem>
          {ACCOUNT_RECEIVABLE_STATUS_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={query.origin ?? "all"}
        onValueChange={(value) => {
          const origin =
            value === "all"
              ? undefined
              : (value as AccountReceivableListQuery["origin"]);

          router.replace(
            buildAccountsReceivableListHref({
              ...query,
              origin,
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[175px]">
          <SelectValue placeholder="Origem" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todas as origens</SelectItem>
          {ACCOUNT_RECEIVABLE_ORIGIN_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {issuers.length > 1 ? (
        <Select
          value={query.issuerId ?? "all"}
          onValueChange={(value) => {
            router.replace(
              buildAccountsReceivableListHref({
                ...query,
                issuerId: value === "all" ? undefined : value,
                page: 1,
              }),
            );
          }}
        >
          <SelectTrigger className="w-full md:w-[220px]">
            <SelectValue placeholder="Emissor" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os emissores</SelectItem>
            {issuers.map((issuer) => (
              <SelectItem key={issuer.id} value={issuer.id}>
                {issuer.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  );
}
