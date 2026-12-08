import { z } from "zod";

import { digitsOnly, isValidCnpj, isValidCpf } from "@/lib/validate-document";

export const supplierPersonTypeSchema = z.enum(["individual", "organization"]);
export const supplierStatusSchema = z.enum(["active", "archived"]);

export const supplierPersonTypeLabels: Record<z.infer<typeof supplierPersonTypeSchema>, string> = {
  organization: "Pessoa Jurídica",
  individual: "Pessoa Física",
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((value) => (!value ? null : value));

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value.toLowerCase()))
  .pipe(z.email({ error: "E-mail inválido" }).nullable());

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value))
  .pipe(z.uuid({ error: "Categoria inválida" }).nullable());

export const supplierSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, { error: "Nome obrigatório" })
      .max(200, { error: "Nome muito longo" }),
    legalName: optionalText(200),
    personType: supplierPersonTypeSchema.default("organization"),
    document: z
      .string()
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((value) => {
        const digits = digitsOnly(value ?? "");
        return digits === "" ? null : digits;
      }),
    email: optionalEmail,
    phone: z
      .string()
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((value) => {
        const digits = digitsOnly(value ?? "");
        return digits === "" ? null : digits;
      }),
    defaultCategoryId: optionalUuid,
    pixKey: optionalText(255),
    notes: optionalText(1000),
  })
  .superRefine((data, ctx) => {
    if (!data.document) return;

    if (data.personType === "individual") {
      if (data.document.length !== 11 || !isValidCpf(data.document)) {
        ctx.addIssue({
          code: "custom",
          message: "CPF inválido",
          path: ["document"],
        });
      }
    } else if (data.document.length !== 14 || !isValidCnpj(data.document)) {
      ctx.addIssue({
        code: "custom",
        message: "CNPJ inválido",
        path: ["document"],
      });
    }
  });

export type SupplierInput = z.infer<typeof supplierSchema>;

const allowedPageSizes = [10, 20, 50] as const;

export const supplierListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  personType: supplierPersonTypeSchema.optional(),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce
    .number()
    .int()
    .catch(20)
    .transform((value) =>
      allowedPageSizes.includes(value as (typeof allowedPageSizes)[number])
        ? (value as (typeof allowedPageSizes)[number])
        : 20,
    ),
});

export type SupplierListQuery = z.infer<typeof supplierListQuerySchema>;

export function parseSupplierListQuery(
  searchParams: Record<string, string | string[] | undefined>,
): SupplierListQuery {
  const get = (key: string) => {
    const value = searchParams[key];
    return typeof value === "string" ? value : undefined;
  };

  return supplierListQuerySchema.parse({
    q: get("q"),
    personType: get("personType"),
    page: get("page"),
    pageSize: get("pageSize"),
  });
}

export type SupplierFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  supplierId?: string;
};
