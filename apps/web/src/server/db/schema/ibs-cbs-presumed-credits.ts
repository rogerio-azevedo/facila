import { pgTable, text } from "drizzle-orm/pg-core";

export const ibsCbsPresumedCredits = pgTable("ibs_cbs_presumed_credits", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  legalBasis: text("legal_basis"),
  appropriationMode: text("appropriation_mode").notNull().default("event"),
});
