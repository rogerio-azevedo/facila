import "server-only";

import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import JSZip from "jszip";

import { getTodayYmdBrazil } from "@/lib/inter-helpers";
import { buildCsvWithBom, buildDreCsv, round2 } from "@/lib/reports-math";
import {
  loadDanfsePdfBufferForServiceInvoice,
  loadNfseXmlBufferForServiceInvoice,
} from "@/server/billing/invoice-documents";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import {
  accountsPayable,
  accountsReceivable,
  bankAccounts,
  bankTransactions,
  clients,
  companies,
  costCenters,
  financialCategories,
  issuers,
  serviceInvoices,
  suppliers,
} from "@/server/db/schema";
import { can } from "@/server/policies";
import { getDreReportForCompanyInternal } from "@/server/reports/dre";

export type AccountantPackPreviewDTO = {
  month: string;
  receivablesCount: number;
  payablesCount: number;
  bankTransactionsCount: number;
  authorizedInvoicesCount: number;
  canceledInvoicesCount: number;
  totalServicesGross: number;
  totalWithheldTaxes: number;
  totalIss: number;
  totalIbsCbs: number;
};

function parseYearMonth(raw?: string | null): {
  month: string;
  startDate: Date;
  endDate: Date;
  startYmd: string;
  endYmd: string;
} {
  const fallback = getTodayYmdBrazil().slice(0, 7);
  const clean = raw && /^\d{4}-\d{2}$/.test(raw.trim()) ? raw.trim() : fallback;
  const [yStr, mStr] = clean.split("-");
  const year = Number(yStr);
  const monthNum = Number(mStr);
  const startDate = new Date(Date.UTC(year, monthNum - 1, 1));
  const endDate = new Date(Date.UTC(year, monthNum, 0));

  return {
    month: clean,
    startDate,
    endDate,
    startYmd: startDate.toISOString().slice(0, 10),
    endYmd: endDate.toISOString().slice(0, 10),
  };
}

function fmtDate(d: Date | null | undefined): string {
  return d ? d.toISOString().slice(0, 10) : "";
}

function fmtNum(val: string | number | null | undefined): string {
  if (val === null || val === undefined || val === "") return "0.00";
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
}

export async function getAccountantPackPreview(
  rawMonth?: string | null,
): Promise<AccountantPackPreviewDTO> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "reports:read")) {
    throw new ForbiddenError();
  }

  const { month, startDate, endDate } = parseYearMonth(rawMonth);

  const [recs, pays, txs, invs] = await Promise.all([
    db
      .select({ id: accountsReceivable.id })
      .from(accountsReceivable)
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          gte(accountsReceivable.competenceDate, startDate),
          lte(accountsReceivable.competenceDate, endDate),
          isNull(accountsReceivable.archivedAt),
        ),
      ),
    db
      .select({ id: accountsPayable.id })
      .from(accountsPayable)
      .where(
        and(
          eq(accountsPayable.companyId, ctx.companyId),
          gte(accountsPayable.competenceDate, startDate),
          lte(accountsPayable.competenceDate, endDate),
          isNull(accountsPayable.archivedAt),
        ),
      ),
    db
      .select({ id: bankTransactions.id })
      .from(bankTransactions)
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          gte(bankTransactions.postedAt, startDate),
          lte(bankTransactions.postedAt, endDate),
        ),
      ),
    db
      .select({
        status: serviceInvoices.status,
        vServ: serviceInvoices.vServ,
        vIss: serviceInvoices.vIss,
        vRetIss: serviceInvoices.vRetIss,
        vRetIrrf: serviceInvoices.vRetIrrf,
        vRetCsll: serviceInvoices.vRetCsll,
        vRetCp: serviceInvoices.vRetCp,
        vIbsUf: serviceInvoices.vIbsUf,
        vIbsMun: serviceInvoices.vIbsMun,
        vCbs: serviceInvoices.vCbs,
      })
      .from(serviceInvoices)
      .innerJoin(
        accountsReceivable,
        eq(serviceInvoices.accountReceivableId, accountsReceivable.id),
      )
      .where(
        and(
          eq(serviceInvoices.companyId, ctx.companyId),
          inArray(serviceInvoices.status, ["authorized", "canceled"]),
          gte(accountsReceivable.competenceDate, startDate),
          lte(accountsReceivable.competenceDate, endDate),
        ),
      ),
  ]);

  let authorizedInvoicesCount = 0;
  let canceledInvoicesCount = 0;
  let totalServicesGross = 0;
  let totalWithheldTaxes = 0;
  let totalIss = 0;
  let totalIbsCbs = 0;

  for (const inv of invs) {
    if (inv.status === "authorized") {
      authorizedInvoicesCount += 1;
      totalServicesGross = round2(totalServicesGross + Number(inv.vServ ?? 0));
      totalIss = round2(totalIss + Number(inv.vIss ?? 0));
      totalWithheldTaxes = round2(
        totalWithheldTaxes +
          Number(inv.vRetIss ?? 0) +
          Number(inv.vRetIrrf ?? 0) +
          Number(inv.vRetCsll ?? 0) +
          Number(inv.vRetCp ?? 0),
      );
      totalIbsCbs = round2(
        totalIbsCbs +
          Number(inv.vIbsUf ?? 0) +
          Number(inv.vIbsMun ?? 0) +
          Number(inv.vCbs ?? 0),
      );
    } else if (inv.status === "canceled") {
      canceledInvoicesCount += 1;
    }
  }

  return {
    month,
    receivablesCount: recs.length,
    payablesCount: pays.length,
    bankTransactionsCount: txs.length,
    authorizedInvoicesCount,
    canceledInvoicesCount,
    totalServicesGross,
    totalWithheldTaxes,
    totalIss,
    totalIbsCbs,
  };
}

export async function buildAccountantPackZip(rawMonth?: string | null): Promise<{
  buffer: Buffer;
  filename: string;
}> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "reports:read")) {
    throw new ForbiddenError();
  }

  const { month, startDate, endDate, startYmd, endYmd } = parseYearMonth(rawMonth);

  const [
    [company],
    recs,
    pays,
    txs,
    invs,
    dreAccrual,
    dreCash,
  ] = await Promise.all([
    db
      .select({ name: companies.name, document: companies.document })
      .from(companies)
      .where(eq(companies.id, ctx.companyId))
      .limit(1),
    db
      .select({
        receivable: accountsReceivable,
        clientName: clients.name,
        clientDocument: clients.document,
        categoryName: financialCategories.name,
        costCenterName: costCenters.name,
      })
      .from(accountsReceivable)
      .innerJoin(clients, eq(accountsReceivable.clientId, clients.id))
      .leftJoin(
        financialCategories,
        eq(accountsReceivable.categoryId, financialCategories.id),
      )
      .leftJoin(costCenters, eq(accountsReceivable.costCenterId, costCenters.id))
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          gte(accountsReceivable.competenceDate, startDate),
          lte(accountsReceivable.competenceDate, endDate),
          isNull(accountsReceivable.archivedAt),
        ),
      )
      .orderBy(asc(accountsReceivable.dueDate)),
    db
      .select({
        payable: accountsPayable,
        supplierName: suppliers.name,
        supplierDocument: suppliers.document,
        categoryName: financialCategories.name,
        costCenterName: costCenters.name,
      })
      .from(accountsPayable)
      .leftJoin(suppliers, eq(accountsPayable.supplierId, suppliers.id))
      .leftJoin(
        financialCategories,
        eq(accountsPayable.categoryId, financialCategories.id),
      )
      .leftJoin(costCenters, eq(accountsPayable.costCenterId, costCenters.id))
      .where(
        and(
          eq(accountsPayable.companyId, ctx.companyId),
          gte(accountsPayable.competenceDate, startDate),
          lte(accountsPayable.competenceDate, endDate),
          isNull(accountsPayable.archivedAt),
        ),
      )
      .orderBy(asc(accountsPayable.dueDate)),
    db
      .select({
        tx: bankTransactions,
        bankName: bankAccounts.name,
        categoryName: financialCategories.name,
        costCenterName: costCenters.name,
      })
      .from(bankTransactions)
      .innerJoin(bankAccounts, eq(bankTransactions.bankAccountId, bankAccounts.id))
      .leftJoin(
        financialCategories,
        eq(bankTransactions.categoryId, financialCategories.id),
      )
      .leftJoin(costCenters, eq(bankTransactions.costCenterId, costCenters.id))
      .where(
        and(
          eq(bankTransactions.companyId, ctx.companyId),
          gte(bankTransactions.postedAt, startDate),
          lte(bankTransactions.postedAt, endDate),
        ),
      )
      .orderBy(asc(bankTransactions.postedAt), asc(bankTransactions.createdAt)),
    db
      .select({
        invoice: serviceInvoices,
        issuerLegalName: issuers.legalName,
        issuerCnpj: issuers.cnpj,
        clientName: clients.name,
        clientDocument: clients.document,
        competenceDate: accountsReceivable.competenceDate,
      })
      .from(serviceInvoices)
      .innerJoin(issuers, eq(serviceInvoices.issuerId, issuers.id))
      .innerJoin(
        accountsReceivable,
        eq(serviceInvoices.accountReceivableId, accountsReceivable.id),
      )
      .innerJoin(clients, eq(accountsReceivable.clientId, clients.id))
      .where(
        and(
          eq(serviceInvoices.companyId, ctx.companyId),
          inArray(serviceInvoices.status, ["authorized", "canceled"]),
          gte(accountsReceivable.competenceDate, startDate),
          lte(accountsReceivable.competenceDate, endDate),
        ),
      )
      .orderBy(asc(serviceInvoices.dpsNumber)),
    getDreReportForCompanyInternal(ctx.companyId, {
      from: startYmd,
      to: endYmd,
      basis: "accrual",
    }),
    getDreReportForCompanyInternal(ctx.companyId, {
      from: startYmd,
      to: endYmd,
      basis: "cash",
    }),
  ]);

  const zip = new JSZip();

  // 1. Contas a Receber
  zip.file(
    "planilhas/contas_a_receber.csv",
    buildCsvWithBom(
      [
        "ID",
        "Cliente",
        "Documento",
        "Descricao",
        "Origem",
        "Competencia",
        "Emissao",
        "Vencimento",
        "Pagamento",
        "Valor Bruto",
        "Desconto Incondicionado",
        "Retencoes NFSe",
        "Valor Pago",
        "Juros",
        "Multa",
        "Nosso Numero",
        "Categoria DRE",
        "Centro de Custo",
        "Status",
      ],
      recs.map((r) => [
        r.receivable.id,
        r.clientName,
        r.clientDocument,
        r.receivable.description,
        r.receivable.origin,
        fmtDate(r.receivable.competenceDate),
        fmtDate(r.receivable.issueDate),
        fmtDate(r.receivable.dueDate),
        fmtDate(r.receivable.paymentDate),
        fmtNum(r.receivable.amount),
        fmtNum(r.receivable.unconditionalDiscount),
        fmtNum(r.receivable.withheldTotal),
        fmtNum(r.receivable.paidAmount),
        fmtNum(r.receivable.interestAmount),
        fmtNum(r.receivable.fineAmount),
        r.receivable.nossoNumero ?? "",
        r.categoryName ?? "",
        r.costCenterName ?? "",
        r.receivable.status,
      ]),
    ),
  );

  // 2. Contas a Pagar
  zip.file(
    "planilhas/contas_a_pagar.csv",
    buildCsvWithBom(
      [
        "ID",
        "Fornecedor",
        "Documento Fornecedor",
        "Descricao",
        "Numero Documento",
        "Competencia",
        "Vencimento",
        "Pagamento",
        "Valor",
        "Valor Pago",
        "Juros",
        "Multa",
        "Desconto",
        "Categoria DRE",
        "Centro de Custo",
        "Status",
      ],
      pays.map((p) => [
        p.payable.id,
        p.supplierName ?? "",
        p.supplierDocument ?? "",
        p.payable.description,
        p.payable.documentNumber ?? "",
        fmtDate(p.payable.competenceDate),
        fmtDate(p.payable.dueDate),
        fmtDate(p.payable.paymentDate),
        fmtNum(p.payable.amount),
        fmtNum(p.payable.paidAmount),
        fmtNum(p.payable.interestAmount),
        fmtNum(p.payable.fineAmount),
        fmtNum(p.payable.discountAmount),
        p.categoryName ?? "",
        p.costCenterName ?? "",
        p.payable.status,
      ]),
    ),
  );

  // 3. Extrato Bancário
  zip.file(
    "planilhas/extrato_bancario.csv",
    buildCsvWithBom(
      [
        "Data",
        "Conta Bancaria",
        "Descricao",
        "Documento",
        "Origem",
        "Categoria DRE",
        "Centro de Custo",
        "Valor",
        "Status",
      ],
      txs.map((t) => [
        fmtDate(t.tx.postedAt),
        t.bankName,
        t.tx.description,
        t.tx.documentNumber ?? "",
        t.tx.source,
        t.categoryName ?? "",
        t.costCenterName ?? "",
        fmtNum(t.tx.amount),
        t.tx.status,
      ]),
    ),
  );

  // 4. DRE Competência & DRE Caixa
  zip.file("planilhas/dre_competencia.csv", buildDreCsv(dreAccrual));
  zip.file("planilhas/dre_caixa.csv", buildDreCsv(dreCash));

  // 5. Resumo Fiscal Exclusivo Facila (Retenções Federais/ISS + Reforma Tributária IBS/CBS)
  zip.file(
    "planilhas/resumo_fiscal_nfse_retencoes_ibs_cbs.csv",
    buildCsvWithBom(
      [
        "DPS Serie",
        "DPS Numero",
        "Status",
        "Ambiente",
        "Leiaute",
        "Chave Acesso",
        "Competencia",
        "Data Autorizacao",
        "Prestador",
        "CNPJ Prestador",
        "Tomador",
        "Doc Tomador",
        "vServ",
        "vBcIss",
        "pAliqIss",
        "vIss",
        "vRetIss",
        "vRetIrrf",
        "vRetCsll",
        "vRetCp (INSS)",
        "vLiq",
        "vBcIbsCbs",
        "vIbsUf",
        "vIbsMun",
        "vCbs",
        "vCredPresIbs",
        "vCredPresCbs",
        "vDifIbsCbs",
        "CST IBS/CBS",
        "cClassTrib",
        "cIndOp",
      ],
      invs.map((row) => [
        row.invoice.dpsSeries,
        row.invoice.dpsNumber,
        row.invoice.status,
        row.invoice.environment,
        row.invoice.layout ?? "",
        row.invoice.accessKey ?? "",
        fmtDate(row.competenceDate),
        fmtDate(row.invoice.authorizedAt),
        row.issuerLegalName,
        row.issuerCnpj,
        row.clientName,
        row.clientDocument,
        fmtNum(row.invoice.vServ),
        fmtNum(row.invoice.vBcIss),
        row.invoice.pAliqIss ?? "",
        fmtNum(row.invoice.vIss),
        fmtNum(row.invoice.vRetIss),
        fmtNum(row.invoice.vRetIrrf),
        fmtNum(row.invoice.vRetCsll),
        fmtNum(row.invoice.vRetCp),
        fmtNum(row.invoice.vLiq),
        fmtNum(row.invoice.vBcIbsCbs),
        fmtNum(row.invoice.vIbsUf),
        fmtNum(row.invoice.vIbsMun),
        fmtNum(row.invoice.vCbs),
        fmtNum(row.invoice.vCredPresIbs),
        fmtNum(row.invoice.vCredPresCbs),
        fmtNum(row.invoice.vDifIbsCbs),
        row.invoice.ibsCbsCst ?? "",
        row.invoice.cClassTrib ?? "",
        row.invoice.cIndOp ?? "",
      ]),
    ),
  );

  // 6. XMLs e DANFSes (Autorizadas e Canceladas — agrupados por emissor quando há múltiplos emissores)
  let xmlAttached = 0;
  let pdfAttached = 0;
  const distinctIssuerCount = new Set(invs.map((row) => row.issuerCnpj)).size;

  for (const row of invs) {
    const statusSubfolder =
      row.invoice.status === "canceled" ? "canceladas" : "autorizadas";
    const safeIssuerPrefix = row.issuerLegalName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 32);
    const folder =
      distinctIssuerCount > 1
        ? `nfse/${row.issuerCnpj}_${safeIssuerPrefix}/${statusSubfolder}`
        : `nfse/${statusSubfolder}`;

    const [xmlRes, pdfRes] = await Promise.all([
      loadNfseXmlBufferForServiceInvoice(row.invoice, { allowCanceled: true }).catch(
        () => null,
      ),
      loadDanfsePdfBufferForServiceInvoice(row.invoice).catch(() => null),
    ]);

    if (xmlRes) {
      zip.file(`${folder}/xml/${xmlRes.filename}`, xmlRes.buffer);
      xmlAttached += 1;
    }
    if (pdfRes) {
      zip.file(`${folder}/pdf/${pdfRes.filename}`, pdfRes.buffer);
      pdfAttached += 1;
    }
  }

  // 7. README do pacote
  const readme = [
    `PACOTE DO CONTADOR — FACILA ERP`,
    `Empresa: ${company?.name ?? ctx.companyId}${company?.document ? ` (${company.document})` : ""}`,
    `Competência: ${month}`,
    `Gerado em: ${new Date().toISOString()}`,
    ``,
    `CONTEÚDO DO ARQUIVO:`,
    `- planilhas/contas_a_receber.csv (${recs.length} registro(s))`,
    `- planilhas/contas_a_pagar.csv (${pays.length} registro(s))`,
    `- planilhas/extrato_bancario.csv (${txs.length} lançamento(s))`,
    `- planilhas/dre_competencia.csv (Resultado Final: R$ ${dreAccrual.totals.finalResult.toFixed(2)})`,
    `- planilhas/dre_caixa.csv (Resultado Final: R$ ${dreCash.totals.finalResult.toFixed(2)})`,
    `- planilhas/resumo_fiscal_nfse_retencoes_ibs_cbs.csv (${invs.length} NFS-e(s))`,
    `- nfse/autorizadas/ e nfse/canceladas/ (${xmlAttached} XML(s) · ${pdfAttached} DANFSe PDF(s))`,
    ``,
    `Obs.: Planilhas exportadas em UTF-8 com BOM e separador ";" para abertura direta no Excel.`,
  ].join("\r\n");

  zip.file("README.txt", readme);

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  const safeCompany = (company?.name ?? "empresa")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 40);

  return {
    buffer,
    filename: `Pacote_Contador_${safeCompany}_${month}.zip`,
  };
}
