import postgres from "postgres";

const VALID_INDICES = new Set(["IPCA", "IGPM", "INPC", "FIXED"]);
const VALID_CYCLES = new Set(["monthly", "quarterly", "semiannual", "annual", "one_time"]);
const VALID_STATUSES = new Set(["active", "inactive", "suspended", "ended"]);
const VALID_PAYMENT_METHODS = new Set([
  "pix",
  "boleto",
  "transfer",
  "cash",
  "credit_card",
  "debit_card",
  "other",
]);

function parseArgs(argv) {
  const args = {
    company: null,
    name: null,
    description: null,
    amount: null,
    startDate: null,
    endDate: null,
    termMonths: null,
    dueDay: 10,
    billingCycle: "monthly",
    autoRenew: true,
    readjustmentIndex: null,
    readjustmentMonth: null,
    status: "active",
    paymentMethod: "boleto",
    autoEmitNfse: true,
    autoEmitBoleto: true,
    apply: false,
  };

  for (const arg of argv) {
    if (arg === "--apply") {
      args.apply = true;
    } else if (arg === "--dry-run") {
      args.apply = false;
    } else if (arg === "--no-auto-renew") {
      args.autoRenew = false;
    } else if (arg === "--no-auto-nfse") {
      args.autoEmitNfse = false;
    } else if (arg === "--no-auto-boleto") {
      args.autoEmitBoleto = false;
    } else if (arg.startsWith("--company=")) {
      args.company = arg.slice("--company=".length).trim();
    } else if (arg.startsWith("--name=")) {
      args.name = arg.slice("--name=".length).trim();
    } else if (arg.startsWith("--description=")) {
      args.description = arg.slice("--description=".length).trim();
    } else if (arg.startsWith("--amount=")) {
      args.amount = Number(arg.slice("--amount=".length));
    } else if (arg.startsWith("--start-date=")) {
      args.startDate = arg.slice("--start-date=".length).trim();
    } else if (arg.startsWith("--end-date=")) {
      args.endDate = arg.slice("--end-date=".length).trim();
    } else if (arg.startsWith("--term-months=")) {
      args.termMonths = Number(arg.slice("--term-months=".length));
    } else if (arg.startsWith("--due-day=")) {
      args.dueDay = Number(arg.slice("--due-day=".length));
    } else if (arg.startsWith("--billing-cycle=")) {
      args.billingCycle = arg.slice("--billing-cycle=".length).trim();
    } else if (arg.startsWith("--index=")) {
      args.readjustmentIndex = arg.slice("--index=".length).trim().toUpperCase();
    } else if (arg.startsWith("--readjustment-month=")) {
      args.readjustmentMonth = Number(arg.slice("--readjustment-month=".length));
    } else if (arg.startsWith("--status=")) {
      args.status = arg.slice("--status=".length).trim();
    } else if (arg.startsWith("--payment-method=")) {
      args.paymentMethod = arg.slice("--payment-method=".length).trim();
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    } else {
      console.error(`Argumento desconhecido: ${arg}`);
      printUsage();
      process.exit(1);
    }
  }

  return args;
}

function printUsage() {
  console.log(`
Uso:
  node --env-file=.env scripts/seed-client-contracts.mjs \\
    --company=<slug-da-empresa> \\
    --name="Portaria Remota" \\
    --amount=1000 \\
    --start-date=2026-01-01 \\
    --term-months=36 \\
    --due-day=10 \\
    --index=IPCA \\
    [--readjustment-month=1] \\
    [--end-date=2028-12-31] \\
    [--apply]

Notas:
  - Por padrão executa em modo --dry-run (não grava no banco).
  - Cria um contrato apenas para clientes da empresa que ainda não possuem
    nenhum contrato (não arquivado), garantindo idempotência.
  - Se --end-date não for informado e --term-months for informado, calcula
    automaticamente (start_date + term_months - 1 dia, ex.: 2026-01-01 + 36m = 2028-12-31).
`);
}

function computeEndDate(startYmd, termMonths) {
  const [y, m, d] = startYmd.split("-").map(Number);
  if (!y || !m || !d) {
    throw new Error(`Data de início inválida (esperado YYYY-MM-DD): "${startYmd}"`);
  }
  // Soma termMonths e subtrai 1 dia para fechar exatamente N meses de vigência
  const end = new Date(Date.UTC(y, m - 1 + termMonths, d - 1));
  const ey = end.getUTCFullYear();
  const em = String(end.getUTCMonth() + 1).padStart(2, "0");
  const ed = String(end.getUTCDate()).padStart(2, "0");
  return `${ey}-${em}-${ed}`;
}

function parseMonthFromYmd(ymd) {
  const parts = ymd.split("-").map(Number);
  return parts[1] ?? null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.company || !args.name || !args.startDate || !Number.isFinite(args.amount) || args.amount <= 0) {
    console.error("Informe --company, --name, --amount (> 0) e --start-date (YYYY-MM-DD).");
    printUsage();
    process.exit(1);
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(args.startDate)) {
    console.error(`--start-date inválido: "${args.startDate}" (use YYYY-MM-DD).`);
    process.exit(1);
  }

  if (args.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(args.endDate)) {
    console.error(`--end-date inválido: "${args.endDate}" (use YYYY-MM-DD).`);
    process.exit(1);
  }

  if (args.termMonths !== null && (!Number.isInteger(args.termMonths) || args.termMonths < 1)) {
    console.error(`--term-months inválido: ${args.termMonths}`);
    process.exit(1);
  }

  if (!Number.isInteger(args.dueDay) || args.dueDay < 1 || args.dueDay > 31) {
    console.error(`--due-day inválido: ${args.dueDay}`);
    process.exit(1);
  }

  if (args.readjustmentIndex && !VALID_INDICES.has(args.readjustmentIndex)) {
    console.error(`--index inválido: "${args.readjustmentIndex}". Use IPCA, IGPM, INPC ou FIXED.`);
    process.exit(1);
  }

  if (!VALID_CYCLES.has(args.billingCycle)) {
    console.error(`--billing-cycle inválido: "${args.billingCycle}".`);
    process.exit(1);
  }

  if (!VALID_STATUSES.has(args.status)) {
    console.error(`--status inválido: "${args.status}".`);
    process.exit(1);
  }

  if (!VALID_PAYMENT_METHODS.has(args.paymentMethod)) {
    console.error(`--payment-method inválido: "${args.paymentMethod}".`);
    process.exit(1);
  }

  const resolvedEndDate =
    args.endDate ?? (args.termMonths ? computeEndDate(args.startDate, args.termMonths) : null);

  const resolvedReadjustmentMonth =
    args.readjustmentMonth ??
    (args.readjustmentIndex ? parseMonthFromYmd(args.startDate) : null);

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL não definida.");
    process.exit(1);
  }

  const sql = postgres(databaseUrl, { max: 1 });

  try {
    const [company] = await sql`
      SELECT id, name, slug
      FROM companies
      WHERE slug = ${args.company}
      LIMIT 1
    `;

    if (!company) {
      console.error(`Empresa não encontrada para o slug "${args.company}".`);
      process.exit(1);
    }

    const clientsWithoutContract = await sql`
      SELECT c.id, c.name, c.document
      FROM clients c
      WHERE c.company_id = ${company.id}
        AND c.archived_at IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM contracts ct
          WHERE ct.company_id = ${company.id}
            AND ct.client_id = c.id
            AND ct.archived_at IS NULL
        )
      ORDER BY c.name ASC
    `;

    const [{ totalClients }] = await sql`
      SELECT count(*)::int AS "totalClients"
      FROM clients
      WHERE company_id = ${company.id} AND archived_at IS NULL
    `;

    const skippedCount = totalClients - clientsWithoutContract.length;
    const formattedAmount = args.amount.toFixed(2);

    console.log("==================================================================");
    console.log(`Modo:              ${args.apply ? "APPLY (GRAVAÇÃO NO BANCO)" : "DRY-RUN (SIMULAÇÃO)"}`);
    console.log(`Empresa:           ${company.name} (${company.slug}) [${company.id}]`);
    console.log(`Contrato:          ${args.name}`);
    console.log(`Valor:             R$ ${formattedAmount} (${args.billingCycle})`);
    console.log(`Vigência:          ${args.startDate} até ${resolvedEndDate ?? "indeterminado"} (${args.termMonths ?? "-"} meses)`);
    console.log(`Vencimento:        dia ${args.dueDay}`);
    console.log(`Reajuste:          ${args.readjustmentIndex ?? "Nenhum"} (mês ${resolvedReadjustmentMonth ?? "-"})`);
    console.log(`Renovação auto:    ${args.autoRenew ? "Sim" : "Não"} | Status: ${args.status} | Pagamento: ${args.paymentMethod}`);
    console.log(`Clientes totais:   ${totalClients}`);
    console.log(`Já com contrato:   ${skippedCount} (serão ignorados)`);
    console.log(`A criar contrato:  ${clientsWithoutContract.length}`);
    console.log("==================================================================\n");

    if (clientsWithoutContract.length === 0) {
      console.log("Nenhum cliente sem contrato encontrado. Nada a fazer.");
      return;
    }

    let created = 0;

    if (args.apply) {
      await sql.begin(async (tx) => {
        for (const client of clientsWithoutContract) {
          await tx`
            INSERT INTO contracts (
              company_id,
              client_id,
              name,
              description,
              original_amount,
              amount,
              start_date,
              end_date,
              term_months,
              due_day,
              billing_cycle,
              auto_renew,
              readjustment_index,
              readjustment_month,
              status,
              payment_method,
              auto_emit_nfse,
              auto_emit_boleto
            )
            VALUES (
              ${company.id},
              ${client.id},
              ${args.name},
              ${args.description},
              ${formattedAmount},
              ${formattedAmount},
              ${args.startDate},
              ${resolvedEndDate},
              ${args.termMonths},
              ${args.dueDay},
              ${args.billingCycle},
              ${args.autoRenew},
              ${args.readjustmentIndex},
              ${resolvedReadjustmentMonth},
              ${args.status},
              ${args.paymentMethod},
              ${args.autoEmitNfse},
              ${args.autoEmitBoleto}
            )
          `;
          created++;
        }
      });

      console.log(`Concluído: ${created} contrato(s) "${args.name}" criado(s) com sucesso.`);
    } else {
      console.log(
        `Simulação concluída: ${clientsWithoutContract.length} contrato(s) seriam criados. Rode com --apply para gravar.`,
      );
    }
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error("Erro ao gerar contratos:", error);
  process.exit(1);
});
