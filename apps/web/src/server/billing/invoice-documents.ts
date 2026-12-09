import "server-only";

import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { parseNfseXml } from "open-nfse";

import { computeReceivableNetBoletoAmount, getTodayYmdBrazil } from "@/lib/inter-helpers";
import { normalizeNfseXmlForParse } from "@/lib/nfse-normalize";
import { db } from "@/server/db";
import { parseNfseNumberFromAccessKey } from "@/lib/parse-nfse-access-key";
import {
  accountsReceivable,
  addresses,
  clients,
  companies,
  issuerNfeSettings,
  issuers,
  municipalities,
  productInvoiceItems,
  productInvoices,
  serviceInvoices,
} from "@/server/db/schema";
import { generateDanfePdf } from "@/server/nfe/danfe-generator";
import {
  buildDanfseDownloadFilename,
  buildDanfseStorageFilename,
  generateModernDanfse,
} from "@/server/nfse/danfse-generator";
import { readNfseFile, uploadNfseFile } from "@/server/storage/r2-certificates";
import { getBoletoPdfBuffer } from "@/server/storage/r2-inter";
import { readProductInvoiceFile } from "@/server/storage/r2-product-invoices";

export function generatePublicPaymentToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

export async function ensurePublicPaymentTokenForReceivable(params: {
  companyId: string;
  accountReceivableId: string;
  currentToken?: string | null;
}): Promise<string> {
  if (params.currentToken?.trim() && params.currentToken.trim().length >= 16) {
    return params.currentToken.trim();
  }

  const token = generatePublicPaymentToken();
  await db
    .update(accountsReceivable)
    .set({
      publicPaymentToken: token,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsReceivable.companyId, params.companyId),
        eq(accountsReceivable.id, params.accountReceivableId),
      ),
    );

  return token;
}

export type PublicReceivableLoaded = {
  receivable: typeof accountsReceivable.$inferSelect;
  client: {
    name: string;
    document: string;
  };
  company: {
    name: string;
    legalName: string | null;
    document: string | null;
    email: string | null;
    phone: string | null;
    logoUrl: string | null;
  };
  invoice: typeof serviceInvoices.$inferSelect | null;
  productInvoice: typeof productInvoices.$inferSelect | null;
  netAmount: number;
  remainingAmount: number;
  isOverdue: boolean;
};

export async function loadPublicReceivableByToken(
  rawToken: string,
): Promise<PublicReceivableLoaded | null> {
  const token = rawToken?.trim();
  if (!token || token.length < 16 || token.length > 64) {
    return null;
  }

  const [row] = await db
    .select({
      receivable: accountsReceivable,
      clientName: clients.name,
      clientDocument: clients.document,
      companyName: companies.name,
      companyLegalName: companies.legalName,
      companyDocument: companies.document,
      companyEmail: companies.email,
      companyPhone: companies.phone,
      companyLogoUrl: companies.logoUrl,
      invoice: serviceInvoices,
      productInvoice: productInvoices,
    })
    .from(accountsReceivable)
    .innerJoin(clients, eq(accountsReceivable.clientId, clients.id))
    .innerJoin(companies, eq(accountsReceivable.companyId, companies.id))
    .leftJoin(
      serviceInvoices,
      eq(accountsReceivable.activeServiceInvoiceId, serviceInvoices.id),
    )
    .leftJoin(
      productInvoices,
      eq(accountsReceivable.activeProductInvoiceId, productInvoices.id),
    )
    .where(
      and(
        eq(accountsReceivable.publicPaymentToken, token),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .limit(1);

  if (!row) return null;

  const netAmount = computeReceivableNetBoletoAmount({
    amount: row.receivable.amount,
    unconditionalDiscount: row.receivable.unconditionalDiscount,
    withheldTotal: row.receivable.withheldTotal,
  });
  const paid = Number(row.receivable.paidAmount ?? 0);
  const remainingAmount = Math.max(0, Math.round((netAmount - paid) * 100) / 100);
  const todayBrazilYmd = getTodayYmdBrazil();
  const dueDateYmd = row.receivable.dueDate.toISOString().slice(0, 10);
  const isOverdue =
    (row.receivable.status === "pending" || row.receivable.status === "partially_paid") &&
    dueDateYmd < todayBrazilYmd;

  return {
    receivable: row.receivable,
    client: {
      name: row.clientName,
      document: row.clientDocument,
    },
    company: {
      name: row.companyName,
      legalName: row.companyLegalName,
      document: row.companyDocument,
      email: row.companyEmail,
      phone: row.companyPhone,
      logoUrl: row.companyLogoUrl,
    },
    invoice: row.invoice ?? null,
    productInvoice: row.productInvoice ?? null,
    netAmount,
    remainingAmount,
    isOverdue,
  };
}

function sanitizeFilename(name: string, fallback: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  return cleaned || fallback;
}

export async function loadBoletoPdfBufferForReceivable(
  receivable: Pick<
    typeof accountsReceivable.$inferSelect,
    "id" | "boletoPdfKey" | "boletoFilename" | "nossoNumero"
  >,
): Promise<{ buffer: Buffer; filename: string } | null> {
  if (!receivable.boletoPdfKey) return null;
  const buffer = await getBoletoPdfBuffer(receivable.boletoPdfKey);
  if (!buffer) return null;

  const rawFilename =
    receivable.boletoFilename ||
    `Boleto_${receivable.nossoNumero || receivable.id.slice(0, 8)}.pdf`;

  return {
    buffer,
    filename: sanitizeFilename(rawFilename, "Boleto.pdf"),
  };
}

export async function loadNfseXmlBufferForServiceInvoice(
  invoice: Pick<
    typeof serviceInvoices.$inferSelect,
    "id" | "nfseXmlKey" | "dpsNumber" | "accessKey" | "status"
  >,
  options?: { allowCanceled?: boolean },
): Promise<{ buffer: Buffer; filename: string } | null> {
  const statusOk =
    invoice.status === "authorized" ||
    (options?.allowCanceled === true && invoice.status === "canceled");
  if (!invoice.nfseXmlKey || !statusOk) return null;
  const buffer = await readNfseFile(invoice.nfseXmlKey);
  const ref = invoice.accessKey?.slice(-12) || String(invoice.dpsNumber);
  return {
    buffer,
    filename: sanitizeFilename(`NFSe_${ref}.xml`, "NFSe.xml"),
  };
}

export async function loadDanfsePdfBufferForServiceInvoice(
  invoice: typeof serviceInvoices.$inferSelect,
): Promise<{ buffer: Buffer; filename: string } | null> {
  if (invoice.status !== "authorized" && invoice.status !== "canceled") {
    return null;
  }

  const isCanceled = invoice.status === "canceled";
  const expectedSuffix = buildDanfseStorageFilename(isCanceled);
  const needsRegeneration =
    Boolean(invoice.nfseXmlKey) &&
    (!invoice.danfseKey || !invoice.danfseKey.endsWith(expectedSuffix));

  if (needsRegeneration && invoice.nfseXmlKey) {
    try {
      const xmlBuffer = await readNfseFile(invoice.nfseXmlKey);
      const xml = normalizeNfseXmlForParse(xmlBuffer.toString("utf8"));
      const nfse = parseNfseXml(xml);

      const tomaLocalidade = nfse.infNFSe.DPS.infDPS.toma?.end?.localidade;
      const tomaCMun =
        tomaLocalidade && "endNac" in tomaLocalidade ? tomaLocalidade.endNac.cMun : undefined;

      const [[issuer], [tomaMunicipality]] = await Promise.all([
        db
          .select({ municipalRegistration: issuers.municipalRegistration })
          .from(issuers)
          .where(eq(issuers.id, invoice.issuerId))
          .limit(1),
        tomaCMun
          ? db
              .select({ name: municipalities.name, uf: municipalities.uf })
              .from(municipalities)
              .where(eq(municipalities.ibgeCode, tomaCMun))
              .limit(1)
          : Promise.resolve([]),
      ]);

      const pdfBuffer = await generateModernDanfse(nfse, {
        ambiente: invoice.environment,
        canceled: isCanceled,
        cancelReason: invoice.cancelReason ?? undefined,
        canceledAt: invoice.canceledAt ?? undefined,
        emitMunicipalRegistration: issuer?.municipalRegistration ?? undefined,
        tomadorMunicipalityLabel: tomaMunicipality
          ? `${tomaMunicipality.name} - ${tomaMunicipality.uf}`
          : undefined,
      });

      const danfseKey = await uploadNfseFile({
        companyId: invoice.companyId,
        serviceInvoiceId: invoice.id,
        kind: "danfse",
        filename: expectedSuffix,
        body: pdfBuffer,
        contentType: "application/pdf",
      });

      await db
        .update(serviceInvoices)
        .set({ danfseKey, updatedAt: new Date() })
        .where(eq(serviceInvoices.id, invoice.id));

      const filename = buildDanfseDownloadFilename({
        nfseNumber: nfse.infNFSe.nNFSe || invoice.dpsNumber,
        accessKey: invoice.accessKey ?? nfse.infNFSe.chaveAcesso,
      });

      return { buffer: pdfBuffer, filename: sanitizeFilename(filename, "DANFSe.pdf") };
    } catch (error) {
      console.error(
        `[public-danfse] Falha ao regenerar DANFSe da nota ${invoice.id}:`,
        error,
      );
    }
  }

  if (!invoice.danfseKey) return null;

  const buffer = await readNfseFile(invoice.danfseKey);
  const filename = buildDanfseDownloadFilename({
    nfseNumber: parseNfseNumberFromAccessKey(invoice.accessKey) ?? invoice.dpsNumber,
    accessKey: invoice.accessKey,
  });

  return {
    buffer,
    filename: sanitizeFilename(filename, "DANFSe.pdf"),
  };
}

export async function loadNfeXmlBufferForProductInvoice(
  invoice: Pick<
    typeof productInvoices.$inferSelect,
    "id" | "nfeProcXmlKey" | "signedXmlKey" | "accessKey" | "number" | "status"
  >,
  options?: { allowCanceled?: boolean },
): Promise<{ buffer: Buffer; filename: string } | null> {
  const statusOk =
    invoice.status === "authorized" ||
    (options?.allowCanceled === true && invoice.status === "cancelled");
  const key = invoice.nfeProcXmlKey || invoice.signedXmlKey;
  if (!key || !statusOk) return null;

  const buffer = await readProductInvoiceFile(key);
  if (!buffer) return null;
  const ref = invoice.accessKey || String(invoice.number);
  return {
    buffer,
    filename: sanitizeFilename(`NFe_${ref}.xml`, "NFe.xml"),
  };
}

export async function loadDanfePdfBufferForProductInvoice(
  invoice: typeof productInvoices.$inferSelect,
): Promise<{ buffer: Buffer; filename: string } | null> {
  if (invoice.status !== "authorized" && invoice.status !== "cancelled") {
    return null;
  }

  let buffer: Buffer | null = invoice.danfePdfKey
    ? await readProductInvoiceFile(invoice.danfePdfKey)
    : null;

  if (!buffer && invoice.accessKey && invoice.recipientSnapshot && invoice.totalsSnapshot) {
    const [[issuer], [settings], issuerAddrs, items] = await Promise.all([
      db.select().from(issuers).where(eq(issuers.id, invoice.issuerId)).limit(1),
      db
        .select()
        .from(issuerNfeSettings)
        .where(eq(issuerNfeSettings.issuerId, invoice.issuerId))
        .limit(1),
      db
        .select()
        .from(addresses)
        .where(
          and(
            eq(addresses.companyId, invoice.companyId),
            eq(addresses.ownerType, "issuer"),
            eq(addresses.issuerOwnerId, invoice.issuerId),
          ),
        ),
      db
        .select()
        .from(productInvoiceItems)
        .where(eq(productInvoiceItems.productInvoiceId, invoice.id)),
    ]);

    const issuerAddr = issuerAddrs.find((a) => a.isPrimary) ?? issuerAddrs[0];
    if (issuer && issuerAddr) {
      buffer = await generateDanfePdf({
        environment: invoice.environment,
        status: invoice.status,
        series: invoice.series,
        number: invoice.number,
        accessKey: invoice.accessKey,
        natOp: invoice.natOp,
        protocol: invoice.protocol,
        authorizedAt: invoice.authorizedAt,
        issuedAt: invoice.issuedAt,
        emitter: {
          legalName: issuer.legalName,
          tradeName: issuer.tradeName,
          cnpj: issuer.cnpj,
          stateRegistration: issuer.stateRegistration ?? "",
          street: issuerAddr.street,
          number: issuerAddr.number || "S/N",
          complement: issuerAddr.complement,
          neighborhood: issuerAddr.neighborhood,
          city: issuerAddr.city,
          uf: issuerAddr.state,
          postalCode: issuerAddr.postalCode,
          phone: issuer.phone,
          crt: settings?.crt ?? 1,
        },
        recipient: invoice.recipientSnapshot,
        totals: invoice.totalsSnapshot,
        transport: invoice.transportSnapshot ?? null,
        billingDuplicates: invoice.billingDuplicatesSnapshot ?? [],
        items: items.map((it) => ({
          sku: it.sku,
          description: it.description,
          ncm: it.ncm,
          csosnOrCst: it.csosn || it.icmsCst || "102",
          cfop: it.cfop,
          unit: it.unit,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          totalPrice: Number(it.totalPrice),
          infAdProd: it.infAdProd,
        })),
        additionalInfo: invoice.additionalInfo,
      });
    }
  }

  if (!buffer) return null;
  const ref = invoice.accessKey || String(invoice.number);
  return {
    buffer,
    filename: sanitizeFilename(`DANFE_${ref}.pdf`, "DANFE.pdf"),
  };
}
