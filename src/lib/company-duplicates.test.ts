import { describe, expect, it } from "vitest";

import {
  detectDuplicateCompanyIds,
  findSimilarCompanies,
  getBaseSlug,
} from "@/lib/company-duplicates";

describe("company-duplicates", () => {
  it("strips auto-generated 8-hex slug suffix", () => {
    expect(getBaseSlug("porter-vitoria-2016045d")).toBe("porter-vitoria");
    expect(getBaseSlug("porter-vitoria")).toBe("porter-vitoria");
    expect(getBaseSlug("empresa-2026")).toBe("empresa-2026");
  });

  it("detects duplicates with accented vs unaccented names", () => {
    const result = detectDuplicateCompanyIds([
      { id: "1", name: "Planejar Contabilidade", slug: "planejar-contabilidade" },
      { id: "2", name: "Porter Vitória", slug: "porter-vitoria-2016045d" },
      { id: "3", name: "Porter Vitoria", slug: "porter-vitoria" },
      { id: "4", name: "Salão Escovato", slug: "salao-escovato" },
    ]);

    expect(Array.from(result).sort()).toEqual(["2", "3"]);
  });

  it("detects duplicates by matching CNPJ", () => {
    const result = detectDuplicateCompanyIds([
      { id: "1", name: "Empresa Matriz", slug: "empresa-matriz", document: "11.222.333/0001-81" },
      { id: "2", name: "Nome Fantasia", slug: "nome-fantasia", document: "11222333000181" },
      { id: "3", name: "Outra Empresa", slug: "outra-empresa", document: null },
    ]);

    expect(Array.from(result).sort()).toEqual(["1", "2"]);
  });

  it("detects duplicates by base slug collision even when renamed", () => {
    const result = detectDuplicateCompanyIds([
      { id: "1", name: "Alpha Serviços", slug: "alpha" },
      { id: "2", name: "Alpha Matriz", slug: "alpha-a1b2c3d4" },
    ]);

    expect(Array.from(result).sort()).toEqual(["1", "2"]);
  });

  it("finds similar companies while excluding the edited company", () => {
    const companies = [
      { id: "1", name: "Porter Vitoria", slug: "porter-vitoria", document: "11222333000181" },
      { id: "2", name: "Salão Escovato", slug: "salao-escovato", document: null },
    ];

    expect(findSimilarCompanies(companies, { name: "Porter Vitória" }).map((c) => c.id)).toEqual([
      "1",
    ]);
    expect(
      findSimilarCompanies(companies, { name: "Porter Vitória", excludeId: "1" }),
    ).toEqual([]);
    expect(
      findSimilarCompanies(companies, { name: "Outro Nome", document: "11.222.333/0001-81" }).map(
        (c) => c.id,
      ),
    ).toEqual(["1"]);
  });
});
