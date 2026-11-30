DO $$ BEGIN
 CREATE TYPE "public"."issuer_tax_regime" AS ENUM('mei', 'simples_nacional', 'lucro_presumido', 'lucro_real');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."issuer_pis_cofins_regime" AS ENUM('none', 'cumulativo', 'nao_cumulativo');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."issuer_ibs_cbs_regime" AS ENUM('regular', 'simples_inside', 'simples_outside', 'mei_exempt');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."client_tax_regime" AS ENUM('mei', 'simples_nacional', 'lucro_presumido', 'lucro_real', 'public_entity', 'exempt');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ibs_cbs_tax_classifications" (
	"code" text PRIMARY KEY NOT NULL,
	"cst" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"legal_basis" text,
	"reduction_percent_ibs" numeric(5, 2) DEFAULT '0' NOT NULL,
	"reduction_percent_cbs" numeric(5, 2) DEFAULT '0' NOT NULL,
	"requires_deferral" boolean DEFAULT false NOT NULL,
	"allows_presumed_credit" boolean DEFAULT false NOT NULL,
	"requires_regular_tax" boolean DEFAULT false NOT NULL,
	"applies_to_services" boolean DEFAULT true NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ibs_cbs_tax_classifications_cst_idx" ON "ibs_cbs_tax_classifications" USING btree ("cst");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "ibs_cbs_presumed_credits" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"legal_basis" text,
	"appropriation_mode" text DEFAULT 'event' NOT NULL
);--> statement-breakpoint

ALTER TABLE "issuers" ADD COLUMN IF NOT EXISTS "tax_regime" "issuer_tax_regime" DEFAULT 'lucro_presumido' NOT NULL;--> statement-breakpoint
ALTER TABLE "issuers" ADD COLUMN IF NOT EXISTS "pis_cofins_regime" "issuer_pis_cofins_regime" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "issuers" ADD COLUMN IF NOT EXISTS "ibs_cbs_regime" "issuer_ibs_cbs_regime" DEFAULT 'regular' NOT NULL;--> statement-breakpoint

UPDATE "issuers"
SET
  "tax_regime" = CASE
    WHEN "op_simp_nac" = '2' THEN 'mei'::"issuer_tax_regime"
    WHEN "op_simp_nac" = '3' THEN 'simples_nacional'::"issuer_tax_regime"
    ELSE 'lucro_presumido'::"issuer_tax_regime"
  END,
  "pis_cofins_regime" = CASE
    WHEN "op_simp_nac" IN ('2', '3') THEN 'none'::"issuer_pis_cofins_regime"
    ELSE 'cumulativo'::"issuer_pis_cofins_regime"
  END,
  "ibs_cbs_regime" = CASE
    WHEN "op_simp_nac" = '2' THEN 'mei_exempt'::"issuer_ibs_cbs_regime"
    WHEN "op_simp_nac" = '3' THEN 'simples_inside'::"issuer_ibs_cbs_regime"
    ELSE 'regular'::"issuer_ibs_cbs_regime"
  END;--> statement-breakpoint

ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "trib_issqn" text DEFAULT '1' NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "ibs_cbs_cst" text DEFAULT '000' NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "p_tot_trib_fed" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "p_tot_trib_est" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "p_tot_trib_mun" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "irrf_retained" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "irrf_rate" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "csrf_retained" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "pis_retained_rate" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "cofins_retained_rate" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "csll_retained_rate" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "inss_retained" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "inss_rate" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "pis_cofins_cst" text DEFAULT '00' NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "emit_own_pis_cofins" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "c_cred_pres" text;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "p_dif_uf" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "p_dif_mun" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "p_dif_cbs" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "cst_reg" text;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "c_class_trib_reg" text;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "allow_bc_adjustment" boolean DEFAULT false NOT NULL;--> statement-breakpoint

UPDATE "issuer_service_profiles"
SET "ibs_cbs_cst" = CASE
  WHEN "c_class_trib" IS NOT NULL AND length(regexp_replace("c_class_trib", '\D', '', 'g')) = 6
    AND substr(regexp_replace("c_class_trib", '\D', '', 'g'), 1, 3) IN ('000', '200', '400', '410', '510', '550')
    THEN substr(regexp_replace("c_class_trib", '\D', '', 'g'), 1, 3)
  WHEN "issqn_cst" IN ('000', '200', '400', '410', '510', '550')
    THEN "issqn_cst"
  ELSE '000'
END;--> statement-breakpoint

ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "tax_regime" "client_tax_regime";--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "government_entity_type" text;--> statement-breakpoint

ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "issuer_id" uuid;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "issuer_service_profile_id" uuid;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "iss_retained_override" boolean;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "irrf_retained_override" boolean;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "csrf_retained_override" boolean;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "inss_retained_override" boolean;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_issuer_id_issuers_id_fk" FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_issuer_service_profile_id_issuer_service_profiles_id_fk" FOREIGN KEY ("issuer_service_profile_id") REFERENCES "public"."issuer_service_profiles"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "unconditional_discount" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "service_location_ibge" text;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "withheld_total" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "split_ibs_cbs_amount" numeric(12, 2);--> statement-breakpoint

ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "layout" text;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_serv" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_bc_iss" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "p_aliq_iss" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_iss" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_ret_iss" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_ret_irrf" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_ret_csll" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_ret_cp" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_liq" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_bc_ibs_cbs" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_ibs_uf" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_ibs_mun" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_cbs" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_cred_pres_ibs" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_cred_pres_cbs" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "v_dif_ibs_cbs" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "ibs_cbs_cst" text;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "c_class_trib" text;--> statement-breakpoint
ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "c_ind_op" text;
