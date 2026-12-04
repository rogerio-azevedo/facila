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
import type { IssuerListQuery } from "@/schemas/issuers";

function buildIssuersListHref(params: IssuerListQuery): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.taxRegime) search.set("taxRegime", params.taxRegime);
  if (params.certificateMode) search.set("certificateMode", params.certificateMode);
  if (params.proxyStatus) search.set("proxyStatus", params.proxyStatus);
  if (params.page > 1) search.set("page", String(params.page));
  if (params.pageSize !== 10) search.set("pageSize", String(params.pageSize));
  const qs = search.toString();
  return qs ? `/issuers?${qs}` : "/issuers";
}

type IssuersFiltersProps = {
  query: IssuerListQuery;
};

export function IssuersFilters({ query }: IssuersFiltersProps) {
  const router = useRouter();
  const [search, setSearch] = useState(query.q);

  useEffect(() => {
    const timeout = setTimeout(() => {
      const trimmed = search.trim();
      if (trimmed === query.q) {
        return;
      }

      router.replace(
        buildIssuersListHref({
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
        placeholder="Buscar emissor por razão social, nome fantasia ou CNPJ"
        className="md:max-w-sm"
      />

      <Select
        value={query.taxRegime ?? "all"}
        onValueChange={(value) => {
          router.replace(
            buildIssuersListHref({
              ...query,
              taxRegime:
                value === "all" ? undefined : (value as IssuerListQuery["taxRegime"]),
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[180px]">
          <SelectValue placeholder="Regime tributário" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos os regimes</SelectItem>
          <SelectItem value="mei">MEI</SelectItem>
          <SelectItem value="simples_nacional">Simples Nacional</SelectItem>
          <SelectItem value="lucro_presumido">Lucro Presumido</SelectItem>
          <SelectItem value="lucro_real">Lucro Real</SelectItem>
        </SelectContent>
      </Select>

      <Select
        value={query.certificateMode ?? "all"}
        onValueChange={(value) => {
          router.replace(
            buildIssuersListHref({
              ...query,
              certificateMode:
                value === "all" ? undefined : (value as IssuerListQuery["certificateMode"]),
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[210px]">
          <SelectValue placeholder="Modo de certificado" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos os modos</SelectItem>
          <SelectItem value="own_a1">Certificado A1 próprio</SelectItem>
          <SelectItem value="delegated_issuer">Via Procuração RFB</SelectItem>
        </SelectContent>
      </Select>

      <Select
        value={query.proxyStatus ?? "all"}
        onValueChange={(value) => {
          router.replace(
            buildIssuersListHref({
              ...query,
              proxyStatus:
                value === "all" ? undefined : (value as IssuerListQuery["proxyStatus"]),
              page: 1,
            }),
          );
        }}
      >
        <SelectTrigger className="w-full md:w-[220px]">
          <SelectValue placeholder="Status da procuração" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Qualquer procuração</SelectItem>
          <SelectItem value="pending_grant">Aguardando outorga do MEI</SelectItem>
          <SelectItem value="pending_acceptance">Aguardando aceite</SelectItem>
          <SelectItem value="active">Procuração ativa</SelectItem>
          <SelectItem value="expired">Procuração expirada</SelectItem>
          <SelectItem value="revoked">Procuração revogada</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
