import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "data");

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const db = postgres(connectionString, { max: 1 });

function readJson(filename) {
  const filePath = path.join(dataDir, filename);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

async function seedMunicipalities() {
  const items = readJson("municipalities.json");
  const rows = items.map((item) => ({
    ibge_code: item.ibgeCode,
    name: item.name,
    uf: item.uf,
    nfse_status: item.nfseStatus,
  }));
  const chunkSize = 500;

  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);

    await db`
      INSERT INTO municipalities ${db(chunk)}
      ON CONFLICT (ibge_code) DO UPDATE SET
        name = EXCLUDED.name,
        uf = EXCLUDED.uf,
        nfse_status = EXCLUDED.nfse_status
    `;
  }

  console.log(`Municipalities seeded: ${items.length}`);
}

async function seedCnaeCodes() {
  const items = readJson("cnae-codes.json");

  await db`
    INSERT INTO cnae_codes ${db(items)}
    ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description
  `;

  console.log(`CNAE codes seeded: ${items.length}`);
}

async function seedNationalServiceCodes() {
  const items = readJson("national-service-codes.json");
  const rows = items.map((item) => ({
    code: item.code,
    description: item.description,
    nbs_code: item.nbsCode ?? null,
  }));

  await db`
    INSERT INTO national_service_codes ${db(rows)}
    ON CONFLICT (code) DO UPDATE SET
      description = EXCLUDED.description,
      nbs_code = EXCLUDED.nbs_code
  `;

  console.log(`National service codes seeded: ${items.length}`);
}

async function seedIbsCbsTaxClassifications() {
  const items = readJson("ibs-cbs-tax-classifications.json");
  const rows = items.map((item) => ({
    code: item.code,
    cst: item.cst,
    name: item.name,
    description: item.description,
    legal_basis: item.legalBasis ?? null,
    reduction_percent_ibs: Number(item.reductionPercentIbs ?? 0).toFixed(2),
    reduction_percent_cbs: Number(item.reductionPercentCbs ?? 0).toFixed(2),
    requires_deferral: Boolean(item.requiresDeferral),
    allows_presumed_credit: Boolean(item.allowsPresumedCredit),
    requires_regular_tax: Boolean(item.requiresRegularTax),
    applies_to_services: item.appliesToServices !== false,
  }));

  await db`
    INSERT INTO ibs_cbs_tax_classifications ${db(rows)}
    ON CONFLICT (code) DO UPDATE SET
      cst = EXCLUDED.cst,
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      legal_basis = EXCLUDED.legal_basis,
      reduction_percent_ibs = EXCLUDED.reduction_percent_ibs,
      reduction_percent_cbs = EXCLUDED.reduction_percent_cbs,
      requires_deferral = EXCLUDED.requires_deferral,
      allows_presumed_credit = EXCLUDED.allows_presumed_credit,
      requires_regular_tax = EXCLUDED.requires_regular_tax,
      applies_to_services = EXCLUDED.applies_to_services
  `;

  console.log(`IBS/CBS tax classifications seeded: ${items.length}`);
}

async function seedIbsCbsPresumedCredits() {
  const items = readJson("ibs-cbs-presumed-credits.json");
  const rows = items.map((item) => ({
    code: item.code,
    name: item.name,
    description: item.description,
    legal_basis: item.legalBasis ?? null,
    appropriation_mode: item.appropriationMode ?? "event",
  }));

  await db`
    INSERT INTO ibs_cbs_presumed_credits ${db(rows)}
    ON CONFLICT (code) DO UPDATE SET
      name = EXCLUDED.name,
      description = EXCLUDED.description,
      legal_basis = EXCLUDED.legal_basis,
      appropriation_mode = EXCLUDED.appropriation_mode
  `;

  console.log(`IBS/CBS presumed credits seeded: ${items.length}`);
}

try {
  await seedMunicipalities();
  await seedCnaeCodes();
  await seedNationalServiceCodes();
  await seedIbsCbsTaxClassifications();
  await seedIbsCbsPresumedCredits();
  console.log("Reference data seed completed.");
} finally {
  await db.end();
}
