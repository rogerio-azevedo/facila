import { z } from "zod";

export const proxyCertificateHolderTypeSchema = z.enum(["cpf", "cnpj"]);
export const proxyCertificateStatusSchema = z.enum(["active", "inactive"]);

export const proxyCertificateUpdateSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, { error: "Informe um nome ou identificação para o procurador" })
    .max(120, { error: "Identificação deve ter no máximo 120 caracteres" }),
  status: proxyCertificateStatusSchema,
});

export type ProxyCertificateUpdateInput = z.infer<typeof proxyCertificateUpdateSchema>;

export const proxyCertificateHolderTypeLabels: Record<"cpf" | "cnpj", string> = {
  cpf: "e-CPF",
  cnpj: "e-CNPJ",
};

export const proxyCertificateStatusLabels: Record<"active" | "inactive", string> = {
  active: "Ativo",
  inactive: "Inativo",
};
