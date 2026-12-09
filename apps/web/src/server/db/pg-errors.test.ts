import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

import { isDuplicateClientDocumentError, DuplicateClientDocumentError } from "@/server/dal/clients";
import { isDuplicateCompanySlugError } from "@/server/dal/companies";
import { isDuplicateIssuerCnpjError } from "@/server/dal/issuers";
import { isDuplicateProxyCertificateDocumentError } from "@/server/dal/proxy-certificates";
import { extractPgError, isPgForeignKeyViolation, isPgUniqueViolation } from "@/server/db/pg-errors";

function makePgError(fields: {
  code: string;
  constraint_name?: string;
  message?: string;
  detail?: string;
}) {
  const err = new Error(fields.message ?? `pg error ${fields.code}`) as Error & {
    code: string;
    constraint_name?: string;
    detail?: string;
  };
  err.name = "PostgresError";
  err.code = fields.code;
  if (fields.constraint_name) err.constraint_name = fields.constraint_name;
  if (fields.detail) err.detail = fields.detail;
  return err;
}

describe("pg-errors & Drizzle 0.45 DrizzleQueryError unwrapping", () => {
  it("extracts code and constraint_name from DrizzleQueryError.cause", () => {
    const pgErr = makePgError({
      code: "23505",
      constraint_name: "clients_company_document_idx",
      message: 'duplicate key value violates unique constraint "clients_company_document_idx"',
    });
    const drizzleErr = new DrizzleQueryError("insert into clients ...", [], pgErr);

    expect(extractPgError(drizzleErr)).toMatchObject({
      code: "23505",
      constraintName: "clients_company_document_idx",
    });
    expect(isPgUniqueViolation(drizzleErr, "clients_company_document_idx")).toBe(true);
    expect(isPgUniqueViolation(drizzleErr, "other_constraint")).toBe(false);
  });

  it("detects duplicate client document from DrizzleQueryError, raw PostgresError, and custom class", () => {
    const pgErr = makePgError({
      code: "23505",
      constraint_name: "clients_company_document_idx",
      message: 'duplicate key value violates unique constraint "clients_company_document_idx"',
    });
    const wrapped = new DrizzleQueryError("insert into clients ...", [], pgErr);
    const otherUnique = new DrizzleQueryError(
      "insert into something ...",
      [],
      makePgError({
        code: "23505",
        constraint_name: "other_unique_idx",
        message: 'duplicate key value violates unique constraint "other_unique_idx"',
      }),
    );

    expect(isDuplicateClientDocumentError(new DuplicateClientDocumentError())).toBe(true);
    expect(isDuplicateClientDocumentError(wrapped)).toBe(true);
    expect(isDuplicateClientDocumentError(pgErr)).toBe(true);
    expect(isDuplicateClientDocumentError({ code: "23505" })).toBe(true);
    expect(isDuplicateClientDocumentError(otherUnique)).toBe(false);
    expect(isDuplicateClientDocumentError(new Error("random"))).toBe(false);
  });

  it("detects duplicate issuer CNPJ, proxy certificate doc, and company slug through DrizzleQueryError", () => {
    const issuerErr = new DrizzleQueryError(
      "insert into issuers ...",
      [],
      makePgError({
        code: "23505",
        constraint_name: "issuers_company_cnpj_idx",
        message: 'duplicate key value violates unique constraint "issuers_company_cnpj_idx"',
      }),
    );
    const proxyErr = new DrizzleQueryError(
      "insert into proxy_certificates ...",
      [],
      makePgError({
        code: "23505",
        constraint_name: "proxy_certificates_company_doc_idx",
        message: 'duplicate key value violates unique constraint "proxy_certificates_company_doc_idx"',
      }),
    );
    const slugErr = new DrizzleQueryError(
      "insert into companies ...",
      [],
      makePgError({
        code: "23505",
        constraint_name: "companies_slug_unique",
      }),
    );

    expect(isDuplicateIssuerCnpjError(issuerErr)).toBe(true);
    expect(isDuplicateIssuerCnpjError(proxyErr)).toBe(false);
    expect(isDuplicateProxyCertificateDocumentError(proxyErr)).toBe(true);
    expect(isDuplicateProxyCertificateDocumentError(issuerErr)).toBe(false);
    expect(isDuplicateCompanySlugError(slugErr)).toBe(true);
  });

  it("detects PostgreSQL foreign key violations (23503) through DrizzleQueryError", () => {
    const fkErr = new DrizzleQueryError(
      "insert into clients ...",
      [],
      makePgError({
        code: "23503",
        constraint_name: "clients_default_issuer_id_issuers_id_fk",
      }),
    );

    expect(isPgForeignKeyViolation(fkErr)).toBe(true);
    expect(isPgForeignKeyViolation(new Error("other"))).toBe(false);
  });
});
