import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { crmPipelines } from "./crm-pipelines";

export const crmStageKindEnum = pgEnum("crm_stage_kind", ["open", "won", "lost"]);

export const crmPipelineStages = pgTable(
  "crm_pipeline_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    pipelineId: uuid("pipeline_id")
      .notNull()
      .references(() => crmPipelines.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull(),
    kind: crmStageKindEnum("kind").notNull().default("open"),
    position: integer("position").notNull().default(0),
    probabilityPercent: smallint("probability_percent").notNull().default(20),
    rottingDays: integer("rotting_days"),
    colorToken: varchar("color_token", { length: 32 }).notNull().default("sky"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_pipeline_stages_company_id_idx").on(table.companyId),
    index("crm_pipeline_stages_pipeline_pos_idx").on(table.pipelineId, table.position),
    check(
      "crm_pipeline_stages_probability_check",
      sql`${table.probabilityPercent} >= 0 AND ${table.probabilityPercent} <= 100`,
    ),
    check(
      "crm_pipeline_stages_rotting_days_check",
      sql`${table.rottingDays} IS NULL OR ${table.rottingDays} >= 1`,
    ),
  ],
);
