const DUMMY_ORIGIN = "http://localhost";
const MAX_RETURN_TO_LENGTH = 500;
const MAX_NESTED_RETURN_TO_LENGTH = 350;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

export function sanitizeReturnTo(value: string | string[] | null | undefined): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_RETURN_TO_LENGTH) {
    return undefined;
  }

  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    CONTROL_CHAR_PATTERN.test(trimmed)
  ) {
    return undefined;
  }

  try {
    const parsed = new URL(trimmed, DUMMY_ORIGIN);
    if (
      parsed.origin !== DUMMY_ORIGIN ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return undefined;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return undefined;
  }
}

export function resolveReturnTo(
  value: string | string[] | null | undefined,
  fallback: string,
): string {
  return sanitizeReturnTo(value) ?? fallback;
}

export function appendReturnTo(href: string, returnTo: string | null | undefined): string {
  let safeReturnTo = sanitizeReturnTo(returnTo);
  if (!safeReturnTo) {
    return href;
  }

  if (safeReturnTo.length > MAX_NESTED_RETURN_TO_LENGTH) {
    const inner = new URL(safeReturnTo, DUMMY_ORIGIN);
    inner.searchParams.delete("returnTo");
    safeReturnTo = `${inner.pathname}${inner.search}${inner.hash}`;
  }

  const parsedHref = new URL(href, DUMMY_ORIGIN);
  parsedHref.searchParams.set("returnTo", safeReturnTo);
  return `${parsedHref.pathname}${parsedHref.search}${parsedHref.hash}`;
}
