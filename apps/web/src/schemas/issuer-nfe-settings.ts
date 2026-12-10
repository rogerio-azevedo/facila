import { z } from "zod";

export const nfeCsosnOptions = ["101", "102", "103", "300", "400", "500", "900"] as const;
export const nfeIcmsCstOptions = ["00", "10", "20", "40", "41", "60", "90"] as const;

export const issuerNfeSettingsSchema = z.object({
  issuerId: z.uuid(),
  enabled: z.boolean().default(true),
  crt: z.coerce.number().int().refine((v) => [1, 2, 3, 4].includes(v), "CRT inválido (1, 2, 3 ou 4)."),
  nfeEnvironment: z.enum(["homologacao", "producao"]).default("homologacao"),
  defaultSeries: z.coerce.number().int().min(1).max(999).default(1),
  nextNumberOverride: z
    .union([z.literal(""), z.null(), z.coerce.number().int().min(1).max(999_999_999)])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  defaultNatOp: z.string().trim().min(2).max(60).default("Venda de mercadoria"),
  defaultCsosn: z.enum(nfeCsosnOptions).default("102"),
  defaultIcmsCst: z.enum(nfeIcmsCstOptions).default("00"),
  defaultOrigin: z.coerce.number().int().min(0).max(8).default(0),
  pCredSn: z.coerce.number().min(0).max(100).default(0),
  defaultPisCst: z.string().trim().min(2).max(2).default("49"),
  defaultCofinsCst: z.string().trim().min(2).max(2).default("49"),
  defaultIpiCst: z.string().trim().min(2).max(2).default("53"),
  defaultIpiCenq: z.string().trim().min(3).max(3).default("999"),
  respTecCnpj: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => {
      const digits = (v ?? "").replace(/\D/g, "");
      return digits.length === 14 ? digits : null;
    }),
  respTecContact: z.string().trim().max(60).optional().nullable(),
  respTecEmail: z.string().trim().max(60).optional().nullable(),
  respTecPhone: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => {
      const digits = (v ?? "").replace(/\D/g, "");
      return digits.length >= 8 ? digits.slice(0, 14) : null;
    }),
});

export type IssuerNfeSettingsInput = z.infer<typeof issuerNfeSettingsSchema>;
