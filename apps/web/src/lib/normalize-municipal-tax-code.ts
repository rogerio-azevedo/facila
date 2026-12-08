export function normalizeMunicipalTaxCode(value: string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const digits = value.replace(/\D/g, "");
  return digits.length > 0 ? digits : undefined;
}

/** Valor aceito pelo XSD nacional da NFS-e (exatamente 3 dígitos). */
export function toXsdMunicipalTaxCode(value: string | null | undefined): string | undefined {
  const digits = normalizeMunicipalTaxCode(value);
  if (!digits) {
    return undefined;
  }

  if (digits.length > 3) {
    return undefined;
  }

  const padded = digits.padStart(3, "0");
  // E0315: '000' não é código de tributação municipal válido.
  return padded === "000" ? undefined : padded;
}
