import postgres from "postgres";

const DEFAULT_CATEGORIES = [
  {
    code: "1.1",
    name: "Receita de Serviços / Contratos",
    type: "income",
    dre_group: "gross_revenue",
    system_role: "default_service_revenue",
  },
  {
    code: "1.2",
    name: "Receita de Serviços Avulsos / Projetos",
    type: "income",
    dre_group: "gross_revenue",
    system_role: null,
  },
  {
    code: "2.1",
    name: "Impostos sobre Faturamento (ISS / Simples / PIS / COFINS / IBS / CBS)",
    type: "expense",
    dre_group: "deductions",
    system_role: "default_tax_expense",
  },
  {
    code: "2.2",
    name: "Descontos, Abatimentos e Retenções",
    type: "expense",
    dre_group: "deductions",
    system_role: null,
  },
  {
    code: "3.1",
    name: "Custos Diretos / Terceiros / Infraestrutura",
    type: "expense",
    dre_group: "direct_cost",
    system_role: null,
  },
  {
    code: "4.1",
    name: "Folha de Pagamento e Encargos",
    type: "expense",
    dre_group: "operating_expense",
    system_role: null,
  },
  {
    code: "4.2",
    name: "Despesas Administrativas e Aluguel",
    type: "expense",
    dre_group: "operating_expense",
    system_role: null,
  },
  {
    code: "4.3",
    name: "Software, Nuvem e Ferramentas",
    type: "expense",
    dre_group: "operating_expense",
    system_role: null,
  },
  {
    code: "4.4",
    name: "Marketing e Comercial",
    type: "expense",
    dre_group: "operating_expense",
    system_role: null,
  },
  {
    code: "4.5",
    name: "Contabilidade, Jurídico e Consultorias",
    type: "expense",
    dre_group: "operating_expense",
    system_role: null,
  },
  {
    code: "5.1",
    name: "Juros e Multas Recebidos",
    type: "income",
    dre_group: "financial_result",
    system_role: "default_interest_income",
  },
  {
    code: "5.2",
    name: "Tarifas Bancárias e Boletos",
    type: "expense",
    dre_group: "financial_result",
    system_role: "default_bank_fee",
  },
  {
    code: "5.3",
    name: "Juros e Multas Pagos",
    type: "expense",
    dre_group: "financial_result",
    system_role: null,
  },
  {
    code: "6.1",
    name: "IRPJ / CSLL",
    type: "expense",
    dre_group: "taxes",
    system_role: null,
  },
  {
    code: "7.1",
    name: "Distribuição de Lucros / Pró-labore Sócios",
    type: "expense",
    dre_group: "distribution",
    system_role: null,
  },
];

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL não definida.");
  process.exit(1);
}

const sql = postgres(databaseUrl, { max: 1 });

try {
  const companies = await sql`SELECT id, name FROM companies ORDER BY created_at ASC`;
  let totalInserted = 0;

  for (const company of companies) {
    const existing = await sql`
      SELECT id, code, name, system_role
      FROM financial_categories
      WHERE company_id = ${company.id} AND archived_at IS NULL
    `;

    const existingRoles = new Set(existing.map((r) => r.system_role).filter(Boolean));
    const existingCodes = new Set(existing.map((r) => r.code).filter(Boolean));
    const existingNames = new Set(existing.map((r) => String(r.name).trim().toLowerCase()));

    let insertedHere = 0;
    for (const cat of DEFAULT_CATEGORIES) {
      if (cat.system_role && existingRoles.has(cat.system_role)) continue;
      if (existingCodes.has(cat.code) || existingNames.has(cat.name.toLowerCase())) continue;

      await sql`
        INSERT INTO financial_categories (company_id, code, name, type, dre_group, system_role)
        VALUES (${company.id}, ${cat.code}, ${cat.name}, ${cat.type}, ${cat.dre_group}, ${cat.system_role})
      `;
      insertedHere += 1;
      totalInserted += 1;
    }

    const active = await sql`
      SELECT id, system_role
      FROM financial_categories
      WHERE company_id = ${company.id} AND archived_at IS NULL AND system_role IS NOT NULL
    `;
    const byRole = new Map(active.map((r) => [r.system_role, r.id]));

    await sql`
      INSERT INTO company_finance_settings (
        company_id,
        default_revenue_category_id,
        default_interest_category_id,
        default_bank_fee_category_id
      )
      VALUES (
        ${company.id},
        ${byRole.get("default_service_revenue") ?? null},
        ${byRole.get("default_interest_income") ?? null},
        ${byRole.get("default_bank_fee") ?? null}
      )
      ON CONFLICT (company_id) DO UPDATE SET
        default_revenue_category_id = COALESCE(company_finance_settings.default_revenue_category_id, EXCLUDED.default_revenue_category_id),
        default_interest_category_id = COALESCE(company_finance_settings.default_interest_category_id, EXCLUDED.default_interest_category_id),
        default_bank_fee_category_id = COALESCE(company_finance_settings.default_bank_fee_category_id, EXCLUDED.default_bank_fee_category_id),
        updated_at = NOW()
    `;

    console.log(`Empresa "${company.name}": ${insertedHere} categoria(s) adicionada(s).`);
  }

  console.log(`Concluído: ${companies.length} empresa(s) processada(s), ${totalInserted} categoria(s) inserida(s).`);
} finally {
  await sql.end();
}
