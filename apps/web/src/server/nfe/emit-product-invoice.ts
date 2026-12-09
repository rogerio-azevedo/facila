import "server-only";

import Decimal from "decimal.js";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import {
  buildNfeAccessKey,
  formatDhEmiForUf,
  generateSafeCNf,
} from "@/lib/nfe/access-key";
import {
  calculateSimplesNfeTaxes,
  isNonFinancialOperation,
  mapPaymentMethodToNfeTPag,
  resolveNfeCfop,
  type SalesOperationType,
  type TaxCalculationItemInput,
} from "@/lib/nfe/tax-engine";
import { getUfFiscalMeta } from "@/lib/nfe/uf-ibge";
import {
  allocateNextFiscalNumber,
} from "@/server/dal/fiscal-number-sequences";
import { getIssuerNfeSettingsInternal } from "@/server/dal/issuer-nfe-settings";
import { getIssuerByIdInternal } from "@/server/dal/issuers";
import {
  createProductInvoiceEventRecord,
  listProductInvoiceEvents,
  updateProductInvoiceEventRecord,
} from "@/server/dal/product-invoice-events";
import {
  createProductInvoiceInutilizationRecord,
  updateProductInvoiceInutilizationRecord,
} from "@/server/dal/product-invoice-inutilizations";
import {
  createProductInvoiceItemsBatch,
  listProductInvoiceItems,
} from "@/server/dal/product-invoice-items";
import {
  createProductInvoiceRecord,
  getProductInvoiceByIdInternal,
  listProductInvoicesNeedingReconciliationInternal,
  updateProductInvoiceRecord,
  type ProductInvoiceRecord,
} from "@/server/dal/product-invoices";
import { db } from "@/server/db";
import {
  accountsReceivable,
  addresses,
  clients,
  products,
  productInvoiceItems,
  salesOrderItems,
  salesOrders,
  type NfeBillingDuplicate,
  type NfePaymentEntry,
  type NfeRecipientSnapshot,
  type NfeTotalsSnapshot,
  type NfeTransportSnapshot,
} from "@/server/db/schema";
import { generateDanfePdf } from "@/server/nfe/danfe-generator";
import {
  defaultProductInvoiceGateway,
  type ProductInvoiceGateway,
} from "@/server/nfe/sefaz-gateway";
import { SefazTransportError } from "@/server/nfe/soap-client";
import {
  buildEventoXml,
  buildInutNfeXml,
  buildNfeProcXml,
  buildNfeXml,
  buildProcEventoNfeXml,
  buildProcInutNfeXml,
  type NfeEmitterInput,
  type NfeRespTecInput,
} from "@/server/nfe/xml-builder";
import { signNfeXml } from "@/server/nfe/xml-signer";
import { resolveSigningCertificateForEmission } from "@/server/nfse/certificate-provider";
import {
  readProductInvoiceFile,
  uploadProductInvoiceFile,
} from "@/server/storage/r2-product-invoices";

function digitsOnly(val: string | null | undefined): string {
  return (val ?? "").replace(/\D/g, "");
}

function prorateAmount(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  if (total <= 0) return weights.map(() => 0);

  const totalDec = new Decimal(total).toDecimalPlaces(2);
  const weightSum = weights.reduce((acc, w) => acc.plus(w), new Decimal(0));
  if (weightSum.lte(0)) {
    const out = weights.map(() => 0);
    out[out.length - 1] = totalDec.toNumber();
    return out;
  }

  let allocated = new Decimal(0);
  return weights.map((w, idx) => {
    if (idx === weights.length - 1) {
      return totalDec.minus(allocated).toDecimalPlaces(2).toNumber();
    }
    const share = totalDec.mul(w).div(weightSum).toDecimalPlaces(2);
    allocated = allocated.plus(share);
    return share.toNumber();
  });
}

function formatYmd(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function nextBackoffDate(attempts: number): Date {
  const minutes = [2, 5, 15, 30, 60][Math.min(attempts, 4)] ?? 60;
  return new Date(Date.now() + minutes * 60_000);
}

async function loadPrimaryAddressInternal(
  companyId: string,
  ownerType: "issuer" | "client",
  ownerId: string,
) {
  const col = ownerType === "issuer" ? addresses.issuerOwnerId : addresses.clientOwnerId;
  const rows = await db
    .select()
    .from(addresses)
    .where(and(eq(addresses.companyId, companyId), eq(addresses.ownerType, ownerType), eq(col, ownerId)))
    .orderBy(asc(addresses.createdAt));

  return rows.find((r) => r.isPrimary) ?? rows[0] ?? null;
}

async function loadEmitterBundle(companyId: string, issuerId: string) {
  const [issuer, settings, issuerAddr] = await Promise.all([
    getIssuerByIdInternal(companyId, issuerId),
    getIssuerNfeSettingsInternal(issuerId, companyId),
    loadPrimaryAddressInternal(companyId, "issuer", issuerId),
  ]);

  if (!issuer) throw new Error("Emissor não encontrado.");
  if (!settings || !settings.enabled) {
    throw new Error(
      "NF-e (Modelo 55) não está habilitada neste emissor. Ative em Emissores → NF-e de Mercadorias.",
    );
  }
  const ieDigits = digitsOnly(issuer.stateRegistration);
  if (!ieDigits) {
    throw new Error("O emissor selecionado não possui Inscrição Estadual (IE) cadastrada.");
  }
  if (
    !issuerAddr ||
    !issuerAddr.street ||
    !issuerAddr.neighborhood ||
    !issuerAddr.city ||
    !issuerAddr.state ||
    !issuerAddr.postalCode
  ) {
    throw new Error(
      "Complete o endereço fiscal do emissor (logradouro, bairro, cidade, UF e CEP) antes de emitir NF-e.",
    );
  }

  const emitter: NfeEmitterInput = {
    cnpj: issuer.cnpj,
    legalName: issuer.legalName,
    tradeName: issuer.tradeName ?? null,
    stateRegistration: ieDigits,
    municipalRegistration: issuer.municipalRegistration ?? null,
    crt: settings.crt,
    street: issuerAddr.street,
    number: issuerAddr.number || "S/N",
    complement: issuerAddr.complement ?? null,
    neighborhood: issuerAddr.neighborhood,
    codMunicipioIbge: issuerAddr.codMunicipioIbge || issuer.codMunicipioIbge,
    city: issuerAddr.city,
    uf: issuerAddr.state.toUpperCase(),
    postalCode: issuerAddr.postalCode,
    phone: issuer.phone ?? null,
  };

  const respTec: NfeRespTecInput | null =
    settings.respTecCnpj &&
    settings.respTecContact &&
    settings.respTecEmail &&
    settings.respTecPhone
      ? {
          cnpj: settings.respTecCnpj,
          contact: settings.respTecContact,
          email: settings.respTecEmail,
          phone: settings.respTecPhone,
        }
      : null;

  return { issuer, settings, emitter, respTec };
}

async function loadRecipientSnapshot(
  companyId: string,
  clientId: string,
): Promise<NfeRecipientSnapshot> {
  const [client, clientAddr] = await Promise.all([
    db.query.clients.findFirst({
      where: and(
        eq(clients.id, clientId),
        eq(clients.companyId, companyId),
        isNull(clients.archivedAt),
      ),
    }),
    loadPrimaryAddressInternal(companyId, "client", clientId),
  ]);

  if (!client) throw new Error("Cliente destinatário não encontrado.");
  if (
    !clientAddr ||
    !clientAddr.street ||
    !clientAddr.neighborhood ||
    !clientAddr.city ||
    !clientAddr.state ||
    !clientAddr.postalCode ||
    !clientAddr.codMunicipioIbge
  ) {
    throw new Error(
      `Complete o endereço fiscal do cliente "${client.name}" (logradouro, bairro, município IBGE, UF e CEP) antes de emitir NF-e.`,
    );
  }

  const ieDigits = digitsOnly(client.stateRegistration);
  let indIEDest: "1" | "2" | "9" =
    client.icmsTaxpayerIndicator === "taxpayer"
      ? "1"
      : client.icmsTaxpayerIndicator === "exempt"
        ? "2"
        : "9";
  if (indIEDest === "1" && !ieDigits) {
    indIEDest = "9";
  }

  return {
    name: client.legalName || client.name,
    document: digitsOnly(client.document),
    personType: client.personType,
    indIEDest,
    ie: indIEDest === "1" ? ieDigits : null,
    email: client.financialEmail || client.email || null,
    phone: client.phone || null,
    street: clientAddr.street,
    number: clientAddr.number || "S/N",
    complement: clientAddr.complement ?? null,
    neighborhood: clientAddr.neighborhood,
    city: clientAddr.city,
    uf: clientAddr.state.toUpperCase(),
    codMunicipioIbge: clientAddr.codMunicipioIbge,
    postalCode: clientAddr.postalCode,
  };
}

async function prepareSalesOrderInvoiceData(params: {
  companyId: string;
  salesOrderId: string;
  issuerId: string;
  finNfe: 1 | 4;
  referencedAccessKey: string | null;
  indPres: number;
  additionalInfo: string | null;
}) {
  const [order, orderItems, emitterBundle] = await Promise.all([
    db.query.salesOrders.findFirst({
      where: and(
        eq(salesOrders.id, params.salesOrderId),
        eq(salesOrders.companyId, params.companyId),
        isNull(salesOrders.archivedAt),
      ),
    }),
    db
      .select()
      .from(salesOrderItems)
      .where(
        and(
          eq(salesOrderItems.companyId, params.companyId),
          eq(salesOrderItems.salesOrderId, params.salesOrderId),
        ),
      )
      .orderBy(asc(salesOrderItems.lineNumber)),
    loadEmitterBundle(params.companyId, params.issuerId),
  ]);

  if (!order) throw new Error("Pedido de venda não encontrado.");
  if (order.status === "canceled") {
    throw new Error("Não é possível emitir NF-e para um pedido cancelado.");
  }
  if (order.status === "draft") {
    throw new Error("Confirme o pedido de venda antes de emitir a NF-e.");
  }
  if (orderItems.length === 0) {
    throw new Error("O pedido de venda não possui itens.");
  }

  const productIds = Array.from(new Set(orderItems.map((i) => i.productId)));
  const [productRows, recipient, arRows] = await Promise.all([
    db
      .select()
      .from(products)
      .where(and(eq(products.companyId, params.companyId), inArray(products.id, productIds))),
    loadRecipientSnapshot(params.companyId, order.clientId),
    db
      .select()
      .from(accountsReceivable)
      .where(
        and(
          eq(accountsReceivable.companyId, params.companyId),
          eq(accountsReceivable.salesOrderId, order.id),
          isNull(accountsReceivable.archivedAt),
        ),
      )
      .orderBy(asc(accountsReceivable.dueDate)),
  ]);

  const productMap = new Map(productRows.map((p) => [p.id, p]));
  const idDest: 1 | 2 =
    emitterBundle.emitter.uf.toUpperCase() === recipient.uf.toUpperCase() ? 1 : 2;
  const operationType: SalesOperationType =
    params.finNfe === 4 ? "return" : (order.operationType as SalesOperationType);

  const weights = orderItems.map((i) => Number(i.totalPrice));
  const freights = prorateAmount(Number(order.freightAmount), weights);
  const insurances = prorateAmount(Number(order.insuranceAmount), weights);
  const discounts = prorateAmount(Number(order.discountAmount), weights);
  const others = prorateAmount(Number(order.otherAmount), weights);

  const taxItemsInput: TaxCalculationItemInput[] = orderItems.map((item, idx) => {
    const prod = productMap.get(item.productId);
    const ncmDigits = digitsOnly(item.ncm || prod?.ncm);
    if (ncmDigits.length !== 8) {
      throw new Error(
        `Item "${item.description}" (${item.sku}) não possui NCM válido de 8 dígitos cadastrado no produto.`,
      );
    }

    const cfop = resolveNfeCfop({
      operationType,
      idDest,
      productCfopInternal: prod?.cfopInternal,
      productCfopInterstate: prod?.cfopInterstate,
      explicitCfop: item.cfop,
    });

    return {
      lineNumber: idx + 1,
      sku: item.sku,
      gtin: prod?.gtin ?? null,
      description: item.description,
      ncm: ncmDigits,
      cest: item.cest || prod?.cest || null,
      cfop,
      unit: item.unit || prod?.unit || "UN",
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      discount: Number(item.discount) + (discounts[idx] ?? 0),
      freight: freights[idx] ?? 0,
      insurance: insurances[idx] ?? 0,
      other: others[idx] ?? 0,
      origin: prod?.origin ?? emitterBundle.settings.defaultOrigin,
      csosn: prod?.csosn ?? emitterBundle.settings.defaultCsosn,
      pisCst: prod?.pisCst ?? emitterBundle.settings.defaultPisCst,
      cofinsCst: prod?.cofinsCst ?? emitterBundle.settings.defaultCofinsCst,
      serialNumbers: item.serialNumbers ?? [],
      warrantyMonths: prod?.warrantyMonths ?? 0,
    };
  });

  const calc = calculateSimplesNfeTaxes({
    crt: emitterBundle.settings.crt,
    operationType,
    defaultCsosn: emitterBundle.settings.defaultCsosn,
    defaultPisCst: emitterBundle.settings.defaultPisCst,
    defaultCofinsCst: emitterBundle.settings.defaultCofinsCst,
    pCredSn: Number(emitterBundle.settings.pCredSn ?? 0),
    items: taxItemsInput,
  });

  const nonFinancial = isNonFinancialOperation(operationType);
  const tPag = mapPaymentMethodToNfeTPag(order.paymentMethod, operationType);
  const payments: NfePaymentEntry[] = [
    {
      tPag,
      vPag: nonFinancial ? 0 : calc.totals.vNF,
      indPag: order.installmentsCount > 1 ? "1" : "0",
    },
  ];

  let billingDuplicates: NfeBillingDuplicate[] = [];
  if (!nonFinancial && calc.totals.vNF > 0) {
    if (arRows.length > 0) {
      billingDuplicates = arRows.map((ar, idx) => ({
        nDup: String(idx + 1).padStart(3, "0"),
        dVenc: formatYmd(ar.dueDate),
        vDup: Number(ar.amount),
      }));
    } else if (order.firstDueDate) {
      const count = Math.max(1, order.installmentsCount);
      const amounts = prorateAmount(
        calc.totals.vNF,
        Array.from({ length: count }, () => 1),
      );
      billingDuplicates = amounts.map((amt, idx) => {
        const due = new Date(order.firstDueDate!);
        due.setUTCMonth(due.getUTCMonth() + idx);
        return {
          nDup: String(idx + 1).padStart(3, "0"),
          dVenc: formatYmd(due),
          vDup: amt,
        };
      });
    }
  }

  const transport: NfeTransportSnapshot = {
    modFrete: (order.freightMode as NfeTransportSnapshot["modFrete"]) || "9",
    carrierName: order.carrierName ?? null,
    carrierDocument: order.carrierDocument ?? null,
    carrierIe: null,
    carrierAddress: null,
    carrierCity: null,
    carrierUf: null,
    volumesCount: order.volumesCount ?? null,
    volumesSpecies: order.volumesCount ? "VOLUMES" : null,
    volumesBrand: null,
    netWeightKg: null,
    grossWeightKg: null,
  };

  const natOp =
    params.finNfe === 4
      ? "Devolução de mercadoria"
      : order.natOp?.trim() || emitterBundle.settings.defaultNatOp;

  const indFinal: 0 | 1 =
    recipient.personType === "individual" || recipient.indIEDest !== "1" ? 1 : 0;

  const combinedAdic = [
    params.additionalInfo?.trim(),
    order.additionalInfo?.trim(),
    `Pedido #${order.orderNumber}`,
  ]
    .filter(Boolean)
    .join(" | ");

  return {
    order,
    orderItems,
    emitterBundle,
    recipient,
    idDest,
    indFinal,
    natOp,
    operationType,
    calc,
    payments,
    billingDuplicates,
    transport,
    arRows,
    combinedAdic: combinedAdic || null,
  };
}

async function finalizeAuthorizedInvoice(params: {
  invoice: ProductInvoiceRecord;
  emitter: NfeEmitterInput;
  signedNfeXml: string;
  protNFeXml: string;
  protocol: string | undefined;
  cStat: string;
  xMotivo: string;
  authority: string;
  dhRecbto?: string;
}) {
  const nfeProcXml = buildNfeProcXml({
    signedNfeXml: params.signedNfeXml,
    protNFeXml: params.protNFeXml,
  });

  const authorizedAt = params.dhRecbto ? new Date(params.dhRecbto) : new Date();
  const safeAuthDate = Number.isNaN(authorizedAt.getTime()) ? new Date() : authorizedAt;

  const items = await listProductInvoiceItems(params.invoice.id, params.invoice.companyId);
  const danfeBuffer = await generateDanfePdf({
    environment: params.invoice.environment,
    status: "authorized",
    series: params.invoice.series,
    number: params.invoice.number,
    accessKey: params.invoice.accessKey!,
    natOp: params.invoice.natOp,
    protocol: params.protocol ?? null,
    authorizedAt: safeAuthDate,
    issuedAt: params.invoice.issuedAt,
    emitter: params.emitter,
    recipient: params.invoice.recipientSnapshot!,
    totals: params.invoice.totalsSnapshot!,
    transport: params.invoice.transportSnapshot ?? null,
    billingDuplicates: params.invoice.billingDuplicatesSnapshot ?? [],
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
    additionalInfo: params.invoice.additionalInfo,
  });

  const [nfeProcXmlKey, danfePdfKey] = await Promise.all([
    uploadProductInvoiceFile({
      companyId: params.invoice.companyId,
      invoiceOrBatchId: params.invoice.id,
      fileName: `NFe${params.invoice.accessKey}-procNFe.xml`,
      contentType: "application/xml",
      body: nfeProcXml,
    }),
    uploadProductInvoiceFile({
      companyId: params.invoice.companyId,
      invoiceOrBatchId: params.invoice.id,
      fileName: `DANFE-${params.invoice.accessKey}.pdf`,
      contentType: "application/pdf",
      body: danfeBuffer,
    }),
  ]);

  const updated = await db.transaction(async (tx) => {
    const inv = await updateProductInvoiceRecord(
      params.invoice.id,
      params.invoice.companyId,
      {
        status: "authorized",
        authority: params.authority,
        cStat: params.cStat,
        xMotivo: params.xMotivo,
        protocol: params.protocol ?? null,
        authorizedAt: safeAuthDate,
        nextCheckAt: null,
        nfeProcXmlKey,
        danfePdfKey,
      },
      tx,
    );

    if (params.invoice.salesOrderId && params.invoice.finNfe === 1) {
      await tx
        .update(salesOrders)
        .set({
          status: "invoiced",
          activeProductInvoiceId: params.invoice.id,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(salesOrders.id, params.invoice.salesOrderId),
            eq(salesOrders.companyId, params.invoice.companyId),
          ),
        );

      await tx
        .update(accountsReceivable)
        .set({
          activeProductInvoiceId: params.invoice.id,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(accountsReceivable.companyId, params.invoice.companyId),
            eq(accountsReceivable.salesOrderId, params.invoice.salesOrderId),
            isNull(accountsReceivable.archivedAt),
          ),
        );
    }

    return inv!;
  });

  return updated;
}

export async function emitProductInvoiceFromSalesOrder(params: {
  companyId: string;
  salesOrderId: string;
  issuerId: string;
  finNfe?: 1 | 4;
  referencedAccessKey?: string | null;
  indPres?: number;
  additionalInfo?: string | null;
  gateway?: ProductInvoiceGateway;
}): Promise<ProductInvoiceRecord> {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const finNfe = params.finNfe ?? 1;

  const prepared = await prepareSalesOrderInvoiceData({
    companyId: params.companyId,
    salesOrderId: params.salesOrderId,
    issuerId: params.issuerId,
    finNfe,
    referencedAccessKey: params.referencedAccessKey ?? null,
    indPres: params.indPres ?? 1,
    additionalInfo: params.additionalInfo ?? null,
  });

  if (finNfe === 1 && prepared.order.activeProductInvoiceId) {
    const existing = await getProductInvoiceByIdInternal(
      prepared.order.activeProductInvoiceId,
      params.companyId,
    );
    if (
      existing &&
      ["authorized", "processing", "reconciliation_required", "retry_pending"].includes(
        existing.status,
      )
    ) {
      throw new Error(
        `Este pedido já possui a NF-e nº ${existing.number} (${existing.status}). Consulte ou gerencie a nota existente.`,
      );
    }
  }

  const resolvedCert = await resolveSigningCertificateForEmission(
    prepared.emitterBundle.issuer,
    { internal: true },
  );
  const cert = await resolvedCert.certificateProvider.load();

  const environment = prepared.emitterBundle.settings.nfeEnvironment;
  const series = prepared.emitterBundle.settings.defaultSeries;
  const now = new Date();
  const dhEmi = formatDhEmiForUf(now, prepared.emitterBundle.emitter.uf);

  // Fase 1: Alocar número + persistir write-ahead + assinar XML
  const { invoice, signedNfeXml } = await db.transaction(async (tx) => {
    const number = await allocateNextFiscalNumber(
      {
        companyId: params.companyId,
        issuerId: params.issuerId,
        environment,
        model: "55",
        series,
      },
      tx,
    );

    const cNf = generateSafeCNf(number);
    const { accessKey, cDv, cUF } = buildNfeAccessKey({
      ufOrIbge: prepared.emitterBundle.emitter.uf,
      dhEmi,
      cnpj: prepared.emitterBundle.emitter.cnpj,
      model: "55",
      series,
      number,
      tpEmis: 1,
      cNf,
    });

    const unsignedXml = buildNfeXml({
      accessKey,
      cUF,
      cNf,
      cDv,
      natOp: prepared.natOp,
      series,
      number,
      dhEmi,
      idDest: prepared.idDest,
      tpEmis: 1,
      environment,
      finNfe,
      referencedAccessKey: params.referencedAccessKey ?? null,
      indFinal: prepared.indFinal,
      indPres: params.indPres ?? 1,
      emitter: prepared.emitterBundle.emitter,
      recipient: prepared.recipient,
      items: prepared.calc.items,
      totals: prepared.calc.totals,
      transport: prepared.transport,
      payments: prepared.payments,
      billingNumber: `PED-${prepared.order.orderNumber}`,
      billingDuplicates: prepared.billingDuplicates,
      additionalInfo: prepared.combinedAdic,
      respTec: prepared.emitterBundle.respTec,
    });

    const signed = signNfeXml({
      xml: unsignedXml,
      referenceTag: "infNFe",
      certPem: cert.certPem,
      keyPem: cert.keyPem,
    });

    const created = await createProductInvoiceRecord(
      {
        companyId: params.companyId,
        issuerId: params.issuerId,
        clientId: prepared.order.clientId,
        salesOrderId: prepared.order.id,
        serviceOrderId: prepared.order.serviceOrderId,
        environment,
        model: "55",
        series,
        number,
        accessKey,
        cNf,
        tpEmis: 1,
        finNfe,
        referencedAccessKey: params.referencedAccessKey ?? null,
        natOp: prepared.natOp,
        idDest: prepared.idDest,
        indFinal: prepared.indFinal,
        indPres: params.indPres ?? 1,
        issuedAt: now,
        status: "processing",
        transmittedAt: now,
        recipientSnapshot: prepared.recipient,
        totalsSnapshot: prepared.calc.totals,
        transportSnapshot: prepared.transport,
        paymentSnapshot: prepared.payments,
        billingDuplicatesSnapshot: prepared.billingDuplicates,
        additionalInfo: prepared.combinedAdic,
      },
      tx,
    );

    await createProductInvoiceItemsBatch(
      prepared.calc.items.map((item, idx) => ({
        companyId: params.companyId,
        productInvoiceId: created.id,
        productId: prepared.orderItems[idx]?.productId ?? null,
        lineNumber: item.lineNumber,
        sku: item.sku,
        gtin: item.gtin ?? null,
        description: item.description.slice(0, 120),
        ncm: item.ncm,
        cest: item.cest ?? null,
        cfop: item.cfop,
        unit: item.unit,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.unitPrice.toFixed(4),
        discount: item.discount.toFixed(2),
        freight: item.freight.toFixed(2),
        insurance: item.insurance.toFixed(2),
        other: item.other.toFixed(2),
        totalPrice: item.totalPrice.toFixed(2),
        origin: item.origin,
        csosn: item.csosn ?? null,
        pisCst: item.pisCst ?? "49",
        cofinsCst: item.cofinsCst ?? "49",
        serialNumbers: item.serialNumbers,
        infAdProd: item.infAdProd,
        taxSnapshot: item.taxSnapshot,
      })),
      tx,
    );

    if (finNfe === 1) {
      await tx
        .update(salesOrders)
        .set({ activeProductInvoiceId: created.id, updatedAt: now })
        .where(eq(salesOrders.id, prepared.order.id));
    }

    return { invoice: created, signedNfeXml: signed };
  });

  // Upload write-ahead do XML assinado
  const signedXmlKey = await uploadProductInvoiceFile({
    companyId: params.companyId,
    invoiceOrBatchId: invoice.id,
    fileName: `NFe${invoice.accessKey}-assinada.xml`,
    contentType: "application/xml",
    body: signedNfeXml,
  });
  if (signedXmlKey) {
    await updateProductInvoiceRecord(invoice.id, params.companyId, { signedXmlKey });
  }

  return transmitSignedProductInvoice({
    invoice: { ...invoice, signedXmlKey },
    emitter: prepared.emitterBundle.emitter,
    signedNfeXml,
    cert: { certPem: cert.certPem, keyPem: cert.keyPem },
    gateway,
  });
}

async function transmitSignedProductInvoice(params: {
  invoice: ProductInvoiceRecord;
  emitter: NfeEmitterInput;
  signedNfeXml: string;
  cert: { certPem: string; keyPem: string };
  gateway: ProductInvoiceGateway;
}): Promise<ProductInvoiceRecord> {
  try {
    const authRes = await params.gateway.authorizeNfe({
      ufOrIbge: params.emitter.uf,
      environment: params.invoice.environment,
      idLote: String(Date.now()).slice(-15),
      signedNfeXml: params.signedNfeXml,
      cert: params.cert,
      tpEmis: params.invoice.tpEmis,
      indSinc: "1",
    });

    if (authRes.outcome === "authorized" && authRes.protNFeXml) {
      return finalizeAuthorizedInvoice({
        invoice: params.invoice,
        emitter: params.emitter,
        signedNfeXml: params.signedNfeXml,
        protNFeXml: authRes.protNFeXml,
        protocol: authRes.protocol,
        cStat: authRes.cStat,
        xMotivo: authRes.xMotivo,
        authority: authRes.authority,
        dhRecbto: authRes.dhRecbto,
      });
    }

    if (authRes.outcome === "processing") {
      return (await updateProductInvoiceRecord(
        params.invoice.id,
        params.invoice.companyId,
        {
          status: "processing",
          authority: authRes.authority,
          cStat: authRes.cStat,
          xMotivo: authRes.xMotivo,
          receiptNumber: authRes.receiptNumber ?? null,
          nextCheckAt: nextBackoffDate(0),
        },
      ))!;
    }

    if (authRes.outcome === "denied") {
      return (await updateProductInvoiceRecord(
        params.invoice.id,
        params.invoice.companyId,
        {
          status: "denied",
          authority: authRes.authority,
          cStat: authRes.cStat,
          xMotivo: authRes.xMotivo,
          protocol: authRes.protocol ?? null,
          nextCheckAt: null,
        },
      ))!;
    }

    if (authRes.outcome === "duplicate") {
      return (await updateProductInvoiceRecord(
        params.invoice.id,
        params.invoice.companyId,
        {
          status: "reconciliation_required",
          authority: authRes.authority,
          cStat: authRes.cStat,
          xMotivo: authRes.xMotivo,
          nextCheckAt: nextBackoffDate(0),
        },
      ))!;
    }

    // Rejeitada pela SEFAZ (pode corrigir e reenviar mantendo o mesmo número!)
    return (await updateProductInvoiceRecord(
      params.invoice.id,
      params.invoice.companyId,
      {
        status: "rejected",
        authority: authRes.authority,
        cStat: authRes.cStat,
        xMotivo: authRes.xMotivo,
        nextCheckAt: null,
      },
    ))!;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Erro de comunicação com a SEFAZ.";
    const needsReconcile =
      !(err instanceof SefazTransportError) ||
      err.kind === "timeout" ||
      err.kind === "http_5xx" ||
      err.kind === "network";

    return (await updateProductInvoiceRecord(
      params.invoice.id,
      params.invoice.companyId,
      {
        status: needsReconcile ? "reconciliation_required" : "rejected",
        xMotivo: message,
        nextCheckAt: needsReconcile ? nextBackoffDate(0) : null,
      },
    ))!;
  }
}

/**
 * Reenvia uma NF-e rejeitada mantendo EXATAMENTE a mesma série e número
 * (zero salto de numeração fiscal), recarregando dados corrigidos do pedido/cliente/emissor.
 */
export async function reemitRejectedProductInvoice(params: {
  companyId: string;
  productInvoiceId: string;
  gateway?: ProductInvoiceGateway;
}): Promise<ProductInvoiceRecord> {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const existing = await getProductInvoiceByIdInternal(
    params.productInvoiceId,
    params.companyId,
  );
  if (!existing) throw new Error("NF-e não encontrada.");
  if (existing.status !== "rejected") {
    throw new Error("Apenas NF-e com status Rejeitada pode ser reenviada corrigida.");
  }
  if (!existing.salesOrderId) {
    throw new Error("NF-e sem pedido de venda vinculado não suporta reenvio automático.");
  }

  const prepared = await prepareSalesOrderInvoiceData({
    companyId: params.companyId,
    salesOrderId: existing.salesOrderId,
    issuerId: existing.issuerId,
    finNfe: existing.finNfe === 4 ? 4 : 1,
    referencedAccessKey: existing.referencedAccessKey,
    indPres: existing.indPres,
    additionalInfo: existing.additionalInfo,
  });

  const resolvedCert = await resolveSigningCertificateForEmission(
    prepared.emitterBundle.issuer,
    { internal: true },
  );
  const cert = await resolvedCert.certificateProvider.load();

  const now = new Date();
  const dhEmi = formatDhEmiForUf(now, prepared.emitterBundle.emitter.uf);
  const cNf = generateSafeCNf(existing.number);
  const { accessKey, cDv, cUF } = buildNfeAccessKey({
    ufOrIbge: prepared.emitterBundle.emitter.uf,
    dhEmi,
    cnpj: prepared.emitterBundle.emitter.cnpj,
    model: existing.model,
    series: existing.series,
    number: existing.number,
    tpEmis: existing.tpEmis,
    cNf,
  });

  const unsignedXml = buildNfeXml({
    accessKey,
    cUF,
    cNf,
    cDv,
    natOp: prepared.natOp,
    series: existing.series,
    number: existing.number,
    dhEmi,
    idDest: prepared.idDest,
    tpEmis: existing.tpEmis,
    environment: existing.environment,
    finNfe: existing.finNfe === 4 ? 4 : 1,
    referencedAccessKey: existing.referencedAccessKey,
    indFinal: prepared.indFinal,
    indPres: existing.indPres,
    emitter: prepared.emitterBundle.emitter,
    recipient: prepared.recipient,
    items: prepared.calc.items,
    totals: prepared.calc.totals,
    transport: prepared.transport,
    payments: prepared.payments,
    billingNumber: `PED-${prepared.order.orderNumber}`,
    billingDuplicates: prepared.billingDuplicates,
    additionalInfo: prepared.combinedAdic,
    respTec: prepared.emitterBundle.respTec,
  });

  const signedNfeXml = signNfeXml({
    xml: unsignedXml,
    referenceTag: "infNFe",
    certPem: cert.certPem,
    keyPem: cert.keyPem,
  });

  const signedXmlKey = await uploadProductInvoiceFile({
    companyId: params.companyId,
    invoiceOrBatchId: existing.id,
    fileName: `NFe${accessKey}-assinada.xml`,
    contentType: "application/xml",
    body: signedNfeXml,
  });

  const refreshed = await db.transaction(async (tx) => {
    await tx
      .delete(productInvoiceItems)
      .where(eq(productInvoiceItems.productInvoiceId, existing.id));

    await createProductInvoiceItemsBatch(
      prepared.calc.items.map((item, idx) => ({
        companyId: params.companyId,
        productInvoiceId: existing.id,
        productId: prepared.orderItems[idx]?.productId ?? null,
        lineNumber: item.lineNumber,
        sku: item.sku,
        gtin: item.gtin ?? null,
        description: item.description.slice(0, 120),
        ncm: item.ncm,
        cest: item.cest ?? null,
        cfop: item.cfop,
        unit: item.unit,
        quantity: item.quantity.toFixed(4),
        unitPrice: item.unitPrice.toFixed(4),
        discount: item.discount.toFixed(2),
        freight: item.freight.toFixed(2),
        insurance: item.insurance.toFixed(2),
        other: item.other.toFixed(2),
        totalPrice: item.totalPrice.toFixed(2),
        origin: item.origin,
        csosn: item.csosn ?? null,
        pisCst: item.pisCst ?? "49",
        cofinsCst: item.cofinsCst ?? "49",
        serialNumbers: item.serialNumbers,
        infAdProd: item.infAdProd,
        taxSnapshot: item.taxSnapshot,
      })),
      tx,
    );

    return (await updateProductInvoiceRecord(
      existing.id,
      params.companyId,
      {
        accessKey,
        cNf,
        natOp: prepared.natOp,
        idDest: prepared.idDest,
        indFinal: prepared.indFinal,
        issuedAt: now,
        transmittedAt: now,
        status: "processing",
        cStat: null,
        xMotivo: null,
        signedXmlKey: signedXmlKey ?? existing.signedXmlKey,
        recipientSnapshot: prepared.recipient,
        totalsSnapshot: prepared.calc.totals,
        transportSnapshot: prepared.transport,
        paymentSnapshot: prepared.payments,
        billingDuplicatesSnapshot: prepared.billingDuplicates,
        additionalInfo: prepared.combinedAdic,
      },
      tx,
    ))!;
  });

  return transmitSignedProductInvoice({
    invoice: refreshed,
    emitter: prepared.emitterBundle.emitter,
    signedNfeXml,
    cert: { certPem: cert.certPem, keyPem: cert.keyPem },
    gateway,
  });
}

export async function discardRejectedProductInvoice(params: {
  companyId: string;
  productInvoiceId: string;
}): Promise<ProductInvoiceRecord> {
  const existing = await getProductInvoiceByIdInternal(
    params.productInvoiceId,
    params.companyId,
  );
  if (!existing) throw new Error("NF-e não encontrada.");
  if (existing.status !== "rejected" && existing.status !== "draft") {
    throw new Error("Apenas NF-e rejeitada ou rascunho pode ser descartada.");
  }

  return db.transaction(async (tx) => {
    const updated = (await updateProductInvoiceRecord(
      existing.id,
      params.companyId,
      { status: "discarded", nextCheckAt: null },
      tx,
    ))!;

    if (existing.salesOrderId) {
      await tx
        .update(salesOrders)
        .set({ activeProductInvoiceId: null, updatedAt: new Date() })
        .where(
          and(
            eq(salesOrders.id, existing.salesOrderId),
            eq(salesOrders.activeProductInvoiceId, existing.id),
          ),
        );
    }

    return updated;
  });
}

export async function reconcileProductInvoice(params: {
  companyId: string;
  productInvoiceId: string;
  gateway?: ProductInvoiceGateway;
}): Promise<ProductInvoiceRecord> {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const invoice = await getProductInvoiceByIdInternal(
    params.productInvoiceId,
    params.companyId,
  );
  if (!invoice) throw new Error("NF-e não encontrada.");
  if (!invoice.accessKey) {
    throw new Error("NF-e sem chave de acesso gerada para consulta na SEFAZ.");
  }

  const emitterBundle = await loadEmitterBundle(params.companyId, invoice.issuerId);
  const resolvedCert = await resolveSigningCertificateForEmission(emitterBundle.issuer, {
    internal: true,
  });
  const cert = await resolvedCert.certificateProvider.load();
  const certPair = { certPem: cert.certPem, keyPem: cert.keyPem };

  // 1) Se tem recibo de lote assíncrono em processamento, consulta recibo primeiro
  if (invoice.receiptNumber && invoice.status === "processing") {
    const batchRes = await gateway.consultBatchReceipt({
      ufOrIbge: emitterBundle.emitter.uf,
      environment: invoice.environment,
      receiptNumber: invoice.receiptNumber,
      cert: certPair,
      tpEmis: invoice.tpEmis,
    });

    if (batchRes.outcome === "authorized" && batchRes.protNFeXml) {
      const signedXmlBuf = invoice.signedXmlKey
        ? await readProductInvoiceFile(invoice.signedXmlKey)
        : null;
      if (signedXmlBuf) {
        return finalizeAuthorizedInvoice({
          invoice,
          emitter: emitterBundle.emitter,
          signedNfeXml: signedXmlBuf.toString("utf8"),
          protNFeXml: batchRes.protNFeXml,
          protocol: batchRes.protocol,
          cStat: batchRes.cStat,
          xMotivo: batchRes.xMotivo,
          authority: batchRes.authority,
          dhRecbto: batchRes.dhRecbto,
        });
      }
    } else if (batchRes.outcome === "rejected") {
      return (await updateProductInvoiceRecord(invoice.id, params.companyId, {
        status: "rejected",
        authority: batchRes.authority,
        cStat: batchRes.cStat,
        xMotivo: batchRes.xMotivo,
        nextCheckAt: null,
      }))!;
    }
  }

  // 2) Consulta protocolo diretamente pela Chave de Acesso (NFeConsultaProtocolo4)
  const consultRes = await gateway.consultProtocol({
    ufOrIbge: emitterBundle.emitter.uf,
    environment: invoice.environment,
    accessKey: invoice.accessKey,
    cert: certPair,
    tpEmis: invoice.tpEmis,
  });

  if (consultRes.outcome === "authorized") {
    const signedXmlBuf = invoice.signedXmlKey
      ? await readProductInvoiceFile(invoice.signedXmlKey)
      : null;

    if (signedXmlBuf && consultRes.protNFeXml) {
      return finalizeAuthorizedInvoice({
        invoice,
        emitter: emitterBundle.emitter,
        signedNfeXml: signedXmlBuf.toString("utf8"),
        protNFeXml: consultRes.protNFeXml,
        protocol: consultRes.protocol,
        cStat: consultRes.cStat,
        xMotivo: consultRes.xMotivo,
        authority: consultRes.authority,
        dhRecbto: consultRes.dhRecbto,
      });
    }

    return (await updateProductInvoiceRecord(invoice.id, params.companyId, {
      status: "authorized",
      authority: consultRes.authority,
      cStat: consultRes.cStat,
      xMotivo: consultRes.xMotivo,
      protocol: consultRes.protocol ?? invoice.protocol,
      authorizedAt: consultRes.dhRecbto ? new Date(consultRes.dhRecbto) : new Date(),
      nextCheckAt: null,
    }))!;
  }

  if (consultRes.outcome === "cancelled") {
    return (await updateProductInvoiceRecord(invoice.id, params.companyId, {
      status: "cancelled",
      authority: consultRes.authority,
      cStat: consultRes.cStat,
      xMotivo: consultRes.xMotivo,
      canceledAt: invoice.canceledAt ?? new Date(),
      nextCheckAt: null,
    }))!;
  }

  if (consultRes.outcome === "denied") {
    return (await updateProductInvoiceRecord(invoice.id, params.companyId, {
      status: "denied",
      authority: consultRes.authority,
      cStat: consultRes.cStat,
      xMotivo: consultRes.xMotivo,
      nextCheckAt: null,
    }))!;
  }

  if (consultRes.outcome === "not_found") {
    return (await updateProductInvoiceRecord(invoice.id, params.companyId, {
      status: "rejected",
      authority: consultRes.authority,
      cStat: consultRes.cStat,
      xMotivo: `${consultRes.xMotivo} (nota não consta na SEFAZ — segura para reenvio corrigido)`,
      nextCheckAt: null,
    }))!;
  }

  const nextAttempts = invoice.reconcileAttempts + 1;
  return (await updateProductInvoiceRecord(invoice.id, params.companyId, {
    status: nextAttempts >= 8 ? "manual_review" : "reconciliation_required",
    authority: consultRes.authority,
    cStat: consultRes.cStat,
    xMotivo: consultRes.xMotivo,
    reconcileAttempts: nextAttempts,
    nextCheckAt: nextAttempts >= 8 ? null : nextBackoffDate(nextAttempts),
  }))!;
}

export async function cancelProductInvoice(params: {
  companyId: string;
  productInvoiceId: string;
  justification: string;
  userId?: string | null;
  gateway?: ProductInvoiceGateway;
}) {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const invoice = await getProductInvoiceByIdInternal(
    params.productInvoiceId,
    params.companyId,
  );
  if (!invoice) throw new Error("NF-e não encontrada.");
  if (invoice.status !== "authorized") {
    throw new Error("Apenas NF-e Autorizada pode ser cancelada.");
  }
  if (!invoice.accessKey || !invoice.protocol) {
    throw new Error("NF-e sem chave de acesso ou protocolo de autorização.");
  }

  const emitterBundle = await loadEmitterBundle(params.companyId, invoice.issuerId);
  const resolvedCert = await resolveSigningCertificateForEmission(emitterBundle.issuer, {
    internal: true,
  });
  const cert = await resolvedCert.certificateProvider.load();
  const { cUF } = getUfFiscalMeta(emitterBundle.emitter.uf);

  const eventRow = await createProductInvoiceEventRecord({
    companyId: params.companyId,
    productInvoiceId: invoice.id,
    eventType: "cancellation",
    tpEvento: "110111",
    seqNumber: 1,
    status: "pending",
    textContent: params.justification,
    createdByUserId: params.userId ?? null,
  });

  const dhEvento = formatDhEmiForUf(new Date(), emitterBundle.emitter.uf);
  const unsignedEvt = buildEventoXml({
    cOrgao: cUF,
    environment: invoice.environment,
    cnpj: emitterBundle.emitter.cnpj,
    accessKey: invoice.accessKey,
    dhEvento,
    tpEvento: "110111",
    nSeqEvento: 1,
    protocol: invoice.protocol,
    textContent: params.justification,
  });

  const signedEventoXml = signNfeXml({
    xml: unsignedEvt,
    referenceTag: "infEvento",
    certPem: cert.certPem,
    keyPem: cert.keyPem,
  });

  const res = await gateway.sendEvent({
    ufOrIbge: emitterBundle.emitter.uf,
    environment: invoice.environment,
    idLote: String(Date.now()).slice(-15),
    signedEventoXml,
    cert: { certPem: cert.certPem, keyPem: cert.keyPem },
    tpEmis: invoice.tpEmis,
  });

  let procEventoXmlKey: string | null = null;
  if (res.authorized && res.retEventoXml) {
    const procXml = buildProcEventoNfeXml({
      signedEventoXml,
      retEventoXml: res.retEventoXml,
    });
    procEventoXmlKey = await uploadProductInvoiceFile({
      companyId: params.companyId,
      invoiceOrBatchId: invoice.id,
      fileName: `procEventoNFe-110111-${invoice.accessKey}.xml`,
      contentType: "application/xml",
      body: procXml,
    });
  }

  await updateProductInvoiceEventRecord(eventRow.id, params.companyId, {
    status: res.authorized ? "authorized" : "rejected",
    cStat: res.cStat,
    xMotivo: res.xMotivo,
    protocol: res.protocol ?? null,
    procEventoXmlKey,
  });

  if (!res.authorized) {
    throw new Error(`SEFAZ rejeitou o cancelamento: [${res.cStat}] ${res.xMotivo}`);
  }

  // Re-gera DANFE com marca d'água "NF-e CANCELADA"
  let canceledDanfeKey = invoice.danfePdfKey;
  if (invoice.recipientSnapshot && invoice.totalsSnapshot) {
    const items = await listProductInvoiceItems(invoice.id, params.companyId);
    const pdfBuf = await generateDanfePdf({
      environment: invoice.environment,
      status: "cancelled",
      series: invoice.series,
      number: invoice.number,
      accessKey: invoice.accessKey,
      natOp: invoice.natOp,
      protocol: invoice.protocol,
      authorizedAt: invoice.authorizedAt,
      issuedAt: invoice.issuedAt,
      emitter: emitterBundle.emitter,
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
    const uploaded = await uploadProductInvoiceFile({
      companyId: params.companyId,
      invoiceOrBatchId: invoice.id,
      fileName: `DANFE-${invoice.accessKey}-CANCELADA.pdf`,
      contentType: "application/pdf",
      body: pdfBuf,
    });
    if (uploaded) canceledDanfeKey = uploaded;
  }

  await db.transaction(async (tx) => {
    await updateProductInvoiceRecord(
      invoice.id,
      params.companyId,
      {
        status: "cancelled",
        canceledAt: new Date(),
        cStat: res.cStat,
        xMotivo: res.xMotivo,
        danfePdfKey: canceledDanfeKey,
      },
      tx,
    );

    if (invoice.salesOrderId) {
      await tx
        .update(salesOrders)
        .set({
          activeProductInvoiceId: null,
          status: "confirmed",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(salesOrders.id, invoice.salesOrderId),
            eq(salesOrders.activeProductInvoiceId, invoice.id),
          ),
        );
    }
  });

  return { ok: true, cStat: res.cStat, xMotivo: res.xMotivo, protocol: res.protocol };
}

export async function issueCorrectionLetter(params: {
  companyId: string;
  productInvoiceId: string;
  correctionText: string;
  userId?: string | null;
  gateway?: ProductInvoiceGateway;
}) {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const invoice = await getProductInvoiceByIdInternal(
    params.productInvoiceId,
    params.companyId,
  );
  if (!invoice) throw new Error("NF-e não encontrada.");
  if (invoice.status !== "authorized") {
    throw new Error("Apenas NF-e Autorizada pode receber Carta de Correção (CC-e).");
  }
  if (!invoice.accessKey) throw new Error("NF-e sem chave de acesso.");

  const existingEvents = await listProductInvoiceEvents(invoice.id, params.companyId);
  const authorizedCceCount = existingEvents.filter(
    (e) => e.eventType === "correction_letter" && e.status === "authorized",
  ).length;
  const nextSeq = authorizedCceCount + 1;
  if (nextSeq > 20) {
    throw new Error("Limite máximo de 20 Cartas de Correção atingido para esta NF-e.");
  }

  const emitterBundle = await loadEmitterBundle(params.companyId, invoice.issuerId);
  const resolvedCert = await resolveSigningCertificateForEmission(emitterBundle.issuer, {
    internal: true,
  });
  const cert = await resolvedCert.certificateProvider.load();
  const { cUF } = getUfFiscalMeta(emitterBundle.emitter.uf);

  const eventRow = await createProductInvoiceEventRecord({
    companyId: params.companyId,
    productInvoiceId: invoice.id,
    eventType: "correction_letter",
    tpEvento: "110110",
    seqNumber: nextSeq,
    status: "pending",
    textContent: params.correctionText,
    createdByUserId: params.userId ?? null,
  });

  const dhEvento = formatDhEmiForUf(new Date(), emitterBundle.emitter.uf);
  const unsignedEvt = buildEventoXml({
    cOrgao: cUF,
    environment: invoice.environment,
    cnpj: emitterBundle.emitter.cnpj,
    accessKey: invoice.accessKey,
    dhEvento,
    tpEvento: "110110",
    nSeqEvento: nextSeq,
    textContent: params.correctionText,
  });

  const signedEventoXml = signNfeXml({
    xml: unsignedEvt,
    referenceTag: "infEvento",
    certPem: cert.certPem,
    keyPem: cert.keyPem,
  });

  const res = await gateway.sendEvent({
    ufOrIbge: emitterBundle.emitter.uf,
    environment: invoice.environment,
    idLote: String(Date.now()).slice(-15),
    signedEventoXml,
    cert: { certPem: cert.certPem, keyPem: cert.keyPem },
    tpEmis: invoice.tpEmis,
  });

  let procEventoXmlKey: string | null = null;
  if (res.authorized && res.retEventoXml) {
    const procXml = buildProcEventoNfeXml({
      signedEventoXml,
      retEventoXml: res.retEventoXml,
    });
    procEventoXmlKey = await uploadProductInvoiceFile({
      companyId: params.companyId,
      invoiceOrBatchId: invoice.id,
      fileName: `procEventoNFe-110110-${String(nextSeq).padStart(2, "0")}-${invoice.accessKey}.xml`,
      contentType: "application/xml",
      body: procXml,
    });
  }

  await updateProductInvoiceEventRecord(eventRow.id, params.companyId, {
    status: res.authorized ? "authorized" : "rejected",
    cStat: res.cStat,
    xMotivo: res.xMotivo,
    protocol: res.protocol ?? null,
    procEventoXmlKey,
  });

  if (!res.authorized) {
    throw new Error(`SEFAZ rejeitou a Carta de Correção: [${res.cStat}] ${res.xMotivo}`);
  }

  return { ok: true, seqNumber: nextSeq, cStat: res.cStat, xMotivo: res.xMotivo };
}

export async function emitReturnProductInvoice(params: {
  companyId: string;
  originalInvoiceId: string;
  natOp?: string;
  additionalInfo?: string | null;
  gateway?: ProductInvoiceGateway;
}): Promise<ProductInvoiceRecord> {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const original = await getProductInvoiceByIdInternal(
    params.originalInvoiceId,
    params.companyId,
  );
  if (!original) throw new Error("NF-e original não encontrada.");
  if (original.status !== "authorized" || !original.accessKey) {
    throw new Error("Apenas NF-e Autorizada com chave de acesso pode gerar nota de devolução.");
  }

  if (original.salesOrderId) {
    return emitProductInvoiceFromSalesOrder({
      companyId: params.companyId,
      salesOrderId: original.salesOrderId,
      issuerId: original.issuerId,
      finNfe: 4,
      referencedAccessKey: original.accessKey,
      indPres: 0,
      additionalInfo:
        params.additionalInfo?.trim() ||
        `Devolução referente à NF-e nº ${original.number} série ${original.series} (chave ${original.accessKey}).`,
      gateway,
    });
  }

  throw new Error(
    "A NF-e original não possui pedido de venda vinculado para gerar devolução automática.",
  );
}

export async function inutilizeProductInvoiceRange(params: {
  companyId: string;
  issuerId: string;
  environment: "homologacao" | "producao";
  series: number;
  startNumber: number;
  endNumber: number;
  year?: number;
  justification: string;
  userId?: string | null;
  gateway?: ProductInvoiceGateway;
}) {
  const gateway = params.gateway ?? defaultProductInvoiceGateway;
  const emitterBundle = await loadEmitterBundle(params.companyId, params.issuerId);
  const resolvedCert = await resolveSigningCertificateForEmission(emitterBundle.issuer, {
    internal: true,
  });
  const cert = await resolvedCert.certificateProvider.load();
  const { cUF } = getUfFiscalMeta(emitterBundle.emitter.uf);
  const year = params.year ?? new Date().getUTCFullYear();

  const row = await createProductInvoiceInutilizationRecord({
    companyId: params.companyId,
    issuerId: params.issuerId,
    environment: params.environment,
    model: "55",
    year,
    series: params.series,
    startNumber: params.startNumber,
    endNumber: params.endNumber,
    justification: params.justification,
    status: "pending",
    createdByUserId: params.userId ?? null,
  });

  const unsignedInut = buildInutNfeXml({
    cUF,
    year,
    cnpj: emitterBundle.emitter.cnpj,
    model: "55",
    series: params.series,
    startNumber: params.startNumber,
    endNumber: params.endNumber,
    justification: params.justification,
    environment: params.environment,
  });

  const signedInutXml = signNfeXml({
    xml: unsignedInut,
    referenceTag: "infInut",
    certPem: cert.certPem,
    keyPem: cert.keyPem,
  });

  const res = await gateway.inutilizeRange({
    ufOrIbge: emitterBundle.emitter.uf,
    environment: params.environment,
    signedInutXml,
    cert: { certPem: cert.certPem, keyPem: cert.keyPem },
  });

  let procInutXmlKey: string | null = null;
  if (res.authorized && res.retInutXml) {
    const procXml = buildProcInutNfeXml({
      signedInutXml,
      retInutXml: res.retInutXml,
    });
    procInutXmlKey = await uploadProductInvoiceFile({
      companyId: params.companyId,
      invoiceOrBatchId: `inut-${row.id}`,
      fileName: `ProcInutNFe-${params.series}-${params.startNumber}-${params.endNumber}.xml`,
      contentType: "application/xml",
      body: procXml,
    });
  }

  await updateProductInvoiceInutilizationRecord(row.id, params.companyId, {
    status: res.authorized ? "authorized" : "rejected",
    cStat: res.cStat,
    xMotivo: res.xMotivo,
    protocol: res.protocol ?? null,
    procInutXmlKey,
  });

  if (!res.authorized) {
    throw new Error(`SEFAZ rejeitou a inutilização: [${res.cStat}] ${res.xMotivo}`);
  }

  return { ok: true, cStat: res.cStat, xMotivo: res.xMotivo, protocol: res.protocol };
}

export async function reconcilePendingProductInvoicesInternal(limit = 20): Promise<{
  checked: number;
  authorized: number;
  rejected: number;
  stillPending: number;
  errors: number;
}> {
  const pending = await listProductInvoicesNeedingReconciliationInternal(limit);
  let authorized = 0;
  let rejected = 0;
  let stillPending = 0;
  let errors = 0;

  for (const inv of pending) {
    try {
      const updated = await reconcileProductInvoice({
        companyId: inv.companyId,
        productInvoiceId: inv.id,
      });
      if (updated.status === "authorized") authorized++;
      else if (updated.status === "rejected" || updated.status === "denied") rejected++;
      else stillPending++;
    } catch {
      errors++;
      await updateProductInvoiceRecord(inv.id, inv.companyId, {
        reconcileAttempts: inv.reconcileAttempts + 1,
        nextCheckAt: nextBackoffDate(inv.reconcileAttempts + 1),
      });
    }
  }

  return {
    checked: pending.length,
    authorized,
    rejected,
    stillPending,
    errors,
  };
}
