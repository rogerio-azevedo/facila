import "server-only";

export type PgErrorInfo = {
  code?: string;
  constraintName?: string;
  detail?: string;
  message?: string;
};

function readStringProperty(target: object, key: string): string | undefined {
  if (!(key in target)) {
    return undefined;
  }
  const value = (target as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Extrai metadados de erro do PostgreSQL tanto de erros diretos do driver (`postgres.js`)
 * quanto de erros encapsulados pelo Drizzle ORM (`DrizzleQueryError` com `error.cause`).
 */
export function extractPgError(error: unknown): PgErrorInfo | null {
  const visited = new Set<unknown>();
  let current: unknown = error;
  let fallback: PgErrorInfo | null = null;

  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    if (visited.has(current)) {
      break;
    }
    visited.add(current);

    const code = readStringProperty(current, "code");
    const constraintName =
      readStringProperty(current, "constraint_name") ??
      readStringProperty(current, "constraint");
    const detail = readStringProperty(current, "detail");
    const message = readStringProperty(current, "message");

    if (code) {
      return { code, constraintName, detail, message };
    }

    if (!fallback && (constraintName || detail || message)) {
      fallback = { constraintName, detail, message };
    }

    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }

  return fallback;
}

export function isPgErrorCode(error: unknown, code: string): boolean {
  return extractPgError(error)?.code === code;
}

export function isPgUniqueViolation(error: unknown, constraintName?: string): boolean {
  const pg = extractPgError(error);
  if (pg?.code !== "23505") {
    return false;
  }

  if (!constraintName) {
    return true;
  }

  if (pg.constraintName) {
    return pg.constraintName === constraintName;
  }

  if (pg.message) {
    return pg.message.includes(constraintName);
  }

  return false;
}

export function isPgForeignKeyViolation(error: unknown): boolean {
  return isPgErrorCode(error, "23503");
}
