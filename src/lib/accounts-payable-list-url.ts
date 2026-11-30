import type { AccountPayableListQuery } from "@/schemas/accounts-payable";

export function buildAccountsPayableListHref(params: AccountPayableListQuery): string {
  const search = new URLSearchParams();

  if (params.q) {
    search.set("q", params.q);
  }

  if (params.supplierId) {
    search.set("supplierId", params.supplierId);
  }

  if (params.categoryId) {
    search.set("categoryId", params.categoryId);
  }

  if (params.status) {
    search.set("status", params.status);
  }

  if (params.dueMonth) {
    search.set("dueMonth", params.dueMonth);
  }

  if (params.page > 1) {
    search.set("page", String(params.page));
  }

  if (params.pageSize !== 10) {
    search.set("pageSize", String(params.pageSize));
  }

  const queryString = search.toString();
  return queryString ? `/accounts-payable?${queryString}` : "/accounts-payable";
}
