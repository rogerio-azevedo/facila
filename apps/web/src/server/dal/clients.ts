import "server-only";

import { and, count, desc, eq, exists, ilike, inArray, or } from "drizzle-orm";

import type { ClientInput, ClientListQuery } from "@/schemas/clients";
import { db, type DbTransaction } from "@/server/db";
import { extractPgError } from "@/server/db/pg-errors";
import { clients, contracts } from "@/server/db/schema";
import {
  ForbiddenError,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { can } from "@/server/policies";

export type ClientListItem = {
  id: string;
  name: string;
  document: string;
  personType: "individual" | "organization";
  phone: string | null;
};

export type ClientSummary = {
  id: string;
  name: string;
};

export type ClientBillingInfo = {
  id: string;
  name: string;
  document: string;
  personType: "individual" | "organization";
  taxRegime:
    | "mei"
    | "simples_nacional"
    | "lucro_presumido"
    | "lucro_real"
    | "public_entity"
    | "exempt"
    | null;
  email: string | null;
  financialEmail: string | null;
  billingEmails: string[];
  batchBillingEnabled: boolean;
  defaultPaymentMethod: string | null;
  defaultIssuerId: string | null;
  defaultBankAccountId: string | null;
};

export type ClientListResult = {
  items: ClientListItem[];
  total: number;
};

export type ClientRecord = typeof clients.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function buildListWhere(companyId: string, query: ClientListQuery) {
  const conditions = [eq(clients.companyId, companyId)];

  if (query.personType) {
    conditions.push(eq(clients.personType, query.personType));
  }

  if (query.q) {
    const documentDigits = query.q.replace(/\D/g, "");

    if (documentDigits) {
      conditions.push(
        or(ilike(clients.name, `%${query.q}%`), ilike(clients.document, `%${documentDigits}%`))!,
      );
    } else {
      conditions.push(ilike(clients.name, `%${query.q}%`));
    }
  }

  if (query.onlyWithActiveContract) {
    conditions.push(
      exists(
        db
          .select({ one: contracts.id })
          .from(contracts)
          .where(
            and(
              eq(contracts.clientId, clients.id),
              eq(contracts.companyId, companyId),
              eq(contracts.status, "active"),
            ),
          ),
      ),
    );
  }

  return and(...conditions);
}

export async function listClients(query: ClientListQuery): Promise<ClientListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  const where = buildListWhere(ctx.companyId, query);
  const offset = (query.page - 1) * query.pageSize;

  const [countRow, rows] = await Promise.all([
    db.select({ total: count() }).from(clients).where(where),
    db
      .select({
        id: clients.id,
        name: clients.name,
        document: clients.document,
        personType: clients.personType,
        phone: clients.phone,
      })
      .from(clients)
      .where(where)
      .orderBy(desc(clients.createdAt))
      .limit(query.pageSize)
      .offset(offset),
  ]);

  return {
    items: rows,
    total: countRow[0]?.total ?? 0,
  };
}

export async function getClientById(clientId: string): Promise<ClientRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.clients.findFirst({
    where: and(eq(clients.id, clientId), eq(clients.companyId, ctx.companyId)),
  });

  return row ?? null;
}

export async function listClientsByIds(clientIds: string[]): Promise<ClientSummary[]> {
  if (clientIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: clients.id,
      name: clients.name,
    })
    .from(clients)
    .where(and(eq(clients.companyId, ctx.companyId), inArray(clients.id, clientIds)));
}

export async function listClientOptions(): Promise<ClientSummary[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: clients.id,
      name: clients.name,
    })
    .from(clients)
    .where(eq(clients.companyId, ctx.companyId))
    .orderBy(clients.name);
}

export async function listClientBillingOptions(): Promise<ClientBillingInfo[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: clients.id,
      name: clients.name,
      document: clients.document,
      personType: clients.personType,
      taxRegime: clients.taxRegime,
      email: clients.email,
      financialEmail: clients.financialEmail,
      billingEmails: clients.billingEmails,
      batchBillingEnabled: clients.batchBillingEnabled,
      defaultPaymentMethod: clients.defaultPaymentMethod,
      defaultIssuerId: clients.defaultIssuerId,
      defaultBankAccountId: clients.defaultBankAccountId,
    })
    .from(clients)
    .where(eq(clients.companyId, ctx.companyId))
    .orderBy(clients.name);
}

export async function listClientsBillingInfoByIds(
  clientIds: string[],
): Promise<ClientBillingInfo[]> {
  if (clientIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: clients.id,
      name: clients.name,
      document: clients.document,
      personType: clients.personType,
      taxRegime: clients.taxRegime,
      email: clients.email,
      financialEmail: clients.financialEmail,
      billingEmails: clients.billingEmails,
      batchBillingEnabled: clients.batchBillingEnabled,
      defaultPaymentMethod: clients.defaultPaymentMethod,
      defaultIssuerId: clients.defaultIssuerId,
      defaultBankAccountId: clients.defaultBankAccountId,
    })
    .from(clients)
    .where(and(eq(clients.companyId, ctx.companyId), inArray(clients.id, clientIds)));
}

export async function createClient(
  input: ClientInput,
  tx?: DbTransaction,
): Promise<ClientRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .insert(clients)
    .values({
      companyId: ctx.companyId,
      name: input.name,
      personType: input.personType,
      document: input.document,
      legalName: input.legalName,
      tradeName: input.tradeName,
      stateRegistration: input.stateRegistration,
      icmsTaxpayerIndicator: input.icmsTaxpayerIndicator,
      municipalRegistration: input.municipalRegistration,
      taxRegime: input.taxRegime ?? null,
      governmentEntityType: input.governmentEntityType ?? null,
      email: input.email,
      financialEmail: input.financialEmail ?? null,
      billingEmails: input.billingEmails,
      batchBillingEnabled: input.batchBillingEnabled,
      defaultPaymentMethod: input.defaultPaymentMethod,
      defaultIssuerId: input.defaultIssuerId,
      defaultBankAccountId: input.defaultBankAccountId,
      phone: input.phone,
    })
    .returning();

  return row;
}

export async function updateClient(
  clientId: string,
  input: ClientInput,
  tx?: DbTransaction,
): Promise<ClientRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .update(clients)
    .set({
      name: input.name,
      personType: input.personType,
      document: input.document,
      legalName: input.legalName,
      tradeName: input.tradeName,
      stateRegistration: input.stateRegistration,
      icmsTaxpayerIndicator: input.icmsTaxpayerIndicator,
      municipalRegistration: input.municipalRegistration,
      taxRegime: input.taxRegime ?? null,
      governmentEntityType: input.governmentEntityType ?? null,
      email: input.email,
      financialEmail: input.financialEmail ?? null,
      billingEmails: input.billingEmails,
      batchBillingEnabled: input.batchBillingEnabled,
      defaultPaymentMethod: input.defaultPaymentMethod,
      defaultIssuerId: input.defaultIssuerId,
      defaultBankAccountId: input.defaultBankAccountId,
      phone: input.phone,
      updatedAt: new Date(),
    })
    .where(and(eq(clients.id, clientId), eq(clients.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export class DuplicateClientDocumentError extends Error {
  constructor() {
    super("duplicate-document");
    this.name = "DuplicateClientDocumentError";
  }
}

export function isDuplicateClientDocumentError(error: unknown): boolean {
  if (error instanceof DuplicateClientDocumentError) {
    return true;
  }

  const pg = extractPgError(error);
  if (pg?.code !== "23505") {
    return false;
  }

  if (pg.constraintName) {
    return pg.constraintName === "clients_company_document_idx";
  }

  if (pg.message) {
    return pg.message.includes("clients_company_document_idx");
  }

  return true;
}

export async function countClientsByCompany(): Promise<Map<string, number>> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      companyId: clients.companyId,
      total: count(),
    })
    .from(clients)
    .groupBy(clients.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countClientsForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(clients)
    .where(eq(clients.companyId, companyId));

  return Number(row?.total ?? 0);
}

export type ClientContactInfo = {
  id: string;
  name: string;
  document: string;
  phone: string | null;
  email: string | null;
  financialEmail: string | null;
};

/**
 * Busca restrita de identificação/contato do cliente já escopada por (clientId, companyId).
 * Usar APENAS em rotas públicas após validar token (ex.: /os/[token]) ou em telas/actions
 * de campo após verificar permissão da OS atribuída ao técnico.
 */
export async function getClientContactInfoInternal(
  clientId: string,
  companyId: string,
): Promise<ClientContactInfo | null> {
  const [row] = await db
    .select({
      id: clients.id,
      name: clients.name,
      document: clients.document,
      phone: clients.phone,
      email: clients.email,
      financialEmail: clients.financialEmail,
    })
    .from(clients)
    .where(and(eq(clients.id, clientId), eq(clients.companyId, companyId)))
    .limit(1);

  return row ?? null;
}

export async function listClientNamesByIdsInternal(
  clientIds: string[],
  companyId: string,
): Promise<ClientSummary[]> {
  if (clientIds.length === 0) {
    return [];
  }

  return db
    .select({
      id: clients.id,
      name: clients.name,
    })
    .from(clients)
    .where(and(eq(clients.companyId, companyId), inArray(clients.id, clientIds)));
}

/**
 * Busca exata por (companyId, document) para vínculo/deduplicação determinística na conversão CRM → ERP.
 * Inclui clientes arquivados para que o serviço de fechamento encaminhe à revisão manual sem reativar silenciosamente.
 */
export async function findClientByDocumentInternal(
  companyId: string,
  normalizedDocument: string,
  tx?: DbTransaction,
): Promise<ClientRecord | null> {
  const row = await dbOrTx(tx).query.clients.findFirst({
    where: and(eq(clients.companyId, companyId), eq(clients.document, normalizedDocument)),
  });
  return row ?? null;
}

export async function getClientByIdInternal(
  companyId: string,
  clientId: string,
  tx?: DbTransaction,
): Promise<ClientRecord | null> {
  const row = await dbOrTx(tx).query.clients.findFirst({
    where: and(eq(clients.companyId, companyId), eq(clients.id, clientId)),
  });
  return row ?? null;
}

/**
 * Criação controlada de cliente originado no CRM.
 * Regra crítica: batchBillingEnabled é SEMPRE definido explicitamente como false.
 */
export async function createClientFromCrmInternal(
  companyId: string,
  input: {
    name: string;
    personType: "individual" | "organization";
    document: string;
    legalName?: string | null;
    tradeName?: string | null;
    email?: string | null;
    phone?: string | null;
  },
  tx?: DbTransaction,
): Promise<ClientRecord> {
  const [row] = await dbOrTx(tx)
    .insert(clients)
    .values({
      companyId,
      name: input.name,
      personType: input.personType,
      document: input.document,
      legalName: input.legalName ?? null,
      tradeName: input.tradeName ?? null,
      icmsTaxpayerIndicator: "non_taxpayer",
      email: input.email ?? null,
      billingEmails: [],
      batchBillingEnabled: false,
      phone: input.phone ?? null,
    })
    .returning();

  return row;
}
