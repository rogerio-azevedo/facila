import {
  boolean,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { cnaeCodes } from "./cnae-codes";
import { financialCategories } from "./financial-categories";
import { issuers } from "./issuers";
import { nationalServiceCodes } from "./national-service-codes";

export const issuerServiceProfiles = pgTable(
  "issuer_service_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    defaultDescription: text("default_description"),
    defaultCategoryId: uuid("default_category_id").references(() => financialCategories.id, {
      onDelete: "set null",
    }),
    cnaeCode: text("cnae_code")
      .notNull()
      .references(() => cnaeCodes.code, { onDelete: "restrict" }),
    nationalServiceCode: text("national_service_code")
      .notNull()
      .references(() => nationalServiceCodes.code, { onDelete: "restrict" }),
    issRate: numeric("iss_rate", { precision: 6, scale: 4 }).notNull(),
    issRetained: boolean("iss_retained").notNull().default(false),
    tribIssqn: text("trib_issqn").notNull().default("1"),
    issqnCst: text("issqn_cst").notNull().default("000"),
    ibsCbsCst: text("ibs_cbs_cst").notNull().default("000"),
    municipalTaxCode: text("municipal_tax_code"),
    nbsCode: text("nbs_code"),
    pTotTribSn: numeric("p_tot_trib_sn", { precision: 6, scale: 4 }),
    pTotTribFed: numeric("p_tot_trib_fed", { precision: 6, scale: 4 }),
    pTotTribEst: numeric("p_tot_trib_est", { precision: 6, scale: 4 }),
    pTotTribMun: numeric("p_tot_trib_mun", { precision: 6, scale: 4 }),
    irrfRetained: boolean("irrf_retained").notNull().default(false),
    irrfRate: numeric("irrf_rate", { precision: 6, scale: 4 }),
    csrfRetained: boolean("csrf_retained").notNull().default(false),
    pisRetainedRate: numeric("pis_retained_rate", { precision: 6, scale: 4 }),
    cofinsRetainedRate: numeric("cofins_retained_rate", { precision: 6, scale: 4 }),
    csllRetainedRate: numeric("csll_retained_rate", { precision: 6, scale: 4 }),
    inssRetained: boolean("inss_retained").notNull().default(false),
    inssRate: numeric("inss_rate", { precision: 6, scale: 4 }),
    pisCofinsCst: text("pis_cofins_cst").notNull().default("00"),
    emitOwnPisCofins: boolean("emit_own_pis_cofins").notNull().default(false),
    cClassTrib: text("c_class_trib"),
    cIndOp: text("c_ind_op"),
    cCredPres: text("c_cred_pres"),
    pDifUf: numeric("p_dif_uf", { precision: 6, scale: 4 }),
    pDifMun: numeric("p_dif_mun", { precision: 6, scale: 4 }),
    pDifCbs: numeric("p_dif_cbs", { precision: 6, scale: 4 }),
    cstReg: text("cst_reg"),
    cClassTribReg: text("c_class_trib_reg"),
    allowBcAdjustment: boolean("allow_bc_adjustment").notNull().default(false),
    indDest: text("ind_dest"),
    finNfse: text("fin_nfse"),
    indFinal: text("ind_final"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("issuer_service_profiles_issuer_id_idx").on(table.issuerId),
    index("issuer_service_profiles_cnae_code_idx").on(table.cnaeCode),
  ],
);
