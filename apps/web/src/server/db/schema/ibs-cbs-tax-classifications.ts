import { boolean, index, numeric, pgTable, text } from "drizzle-orm/pg-core";

export const ibsCbsTaxClassifications = pgTable(
  "ibs_cbs_tax_classifications",
  {
    code: text("code").primaryKey(),
    cst: text("cst").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    legalBasis: text("legal_basis"),
    reductionPercentIbs: numeric("reduction_percent_ibs", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    reductionPercentCbs: numeric("reduction_percent_cbs", { precision: 5, scale: 2 })
      .notNull()
      .default("0"),
    requiresDeferral: boolean("requires_deferral").notNull().default(false),
    allowsPresumedCredit: boolean("allows_presumed_credit").notNull().default(false),
    requiresRegularTax: boolean("requires_regular_tax").notNull().default(false),
    appliesToServices: boolean("applies_to_services").notNull().default(true),
  },
  (table) => [index("ibs_cbs_tax_classifications_cst_idx").on(table.cst)],
);
