import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export const mobileSyncMutations = pgTable(
  "mobile_sync_mutations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientMutationId: text("client_mutation_id").notNull(),
    mutationType: text("mutation_type").notNull(),
    entityId: uuid("entity_id"),
    appliedAt: timestamp("applied_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("mobile_sync_mutations_company_client_id_uidx").on(
      table.companyId,
      table.clientMutationId,
    ),
    index("mobile_sync_mutations_applied_idx").on(table.companyId, table.appliedAt),
  ],
);
