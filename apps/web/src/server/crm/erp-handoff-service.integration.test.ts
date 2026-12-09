import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

const isolatedDbUrl = process.env.FACILA_ISOLATED_TEST_DB_URL;

describe.skipIf(!isolatedDbUrl)(
  "CRM → ERP handoff integration (isolated PostgreSQL: scope + concurrent OS sequence)",
  () => {
    let companyId: string;
    let otherCompanyId: string;
    let adminUserId: string;
    let memberUserId: string;
    let sales1UserId: string;
    let sales2UserId: string;
    let clientId: string;
    let otherClientId: string;
    let wonOppSales1Id: string;

    beforeAll(async () => {
      process.env.DATABASE_URL = isolatedDbUrl!;
      const [{ db }, schema, { ensureCrmInitializedForCompany }] = await Promise.all([
        import("@/server/db"),
        import("@/server/db/schema"),
        import("@/server/crm/bootstrap"),
      ]);

      const suffix = crypto.randomBytes(4).toString("hex");
      const [company] = await db
        .insert(schema.companies)
        .values({
          name: `RF de Azevedo Isolada ${suffix}`,
          slug: `rf-azevedo-iso-${suffix}`,
        })
        .returning();
      companyId = company.id;

      const [otherCompany] = await db
        .insert(schema.companies)
        .values({
          name: `Outra Empresa Isolada ${suffix}`,
          slug: `outra-iso-${suffix}`,
        })
        .returning();
      otherCompanyId = otherCompany.id;

      const insertedUsers = await db
        .insert(schema.users)
        .values([
          { name: "Admin RF", email: `admin-${suffix}@rf.test` },
          { name: "Member RF", email: `member-${suffix}@rf.test` },
          { name: "Vendedor 1", email: `sales1-${suffix}@rf.test` },
          { name: "Vendedor 2", email: `sales2-${suffix}@rf.test` },
        ])
        .returning();

      adminUserId = insertedUsers[0]!.id;
      memberUserId = insertedUsers[1]!.id;
      sales1UserId = insertedUsers[2]!.id;
      sales2UserId = insertedUsers[3]!.id;

      await db.insert(schema.companyMembers).values([
        { companyId, userId: adminUserId, role: "admin" },
        { companyId, userId: memberUserId, role: "member" },
        { companyId, userId: sales1UserId, role: "sales" },
        { companyId, userId: sales2UserId, role: "sales" },
      ]);

      const [client, otherClient] = await db
        .insert(schema.clients)
        .values([
          {
            companyId,
            name: "Cliente Ganho CRM",
            personType: "organization",
            document: "11222333000181",
          },
          {
            companyId,
            name: "Outro Cliente ERP",
            personType: "organization",
            document: "22333444000192",
          },
        ])
        .returning();
      clientId = client!.id;
      otherClientId = otherClient!.id;

      const bundle = await ensureCrmInitializedForCompany(companyId);
      const wonStage = bundle.stages.find((s) => s.kind === "won")!;

      const [account] = await db
        .insert(schema.crmAccounts)
        .values({
          companyId,
          ownerUserId: sales1UserId,
          clientId,
          name: "Cliente Ganho CRM",
          personType: "organization",
          normalizedDocument: "11222333000181",
        })
        .returning();

      const [opp] = await db
        .insert(schema.crmOpportunities)
        .values({
          companyId,
          pipelineId: bundle.pipelines[0]!.id,
          stageId: wonStage.id,
          accountId: account!.id,
          ownerUserId: sales1UserId,
          title: "Projeto CFTV Completo",
          status: "won",
          conversionStatus: "linked",
          wonAt: new Date(),
        })
        .returning();
      wonOppSales1Id = opp!.id;
    });

    afterAll(async () => {
      if (!isolatedDbUrl) return;
      const [{ db }, schema] = await Promise.all([
        import("@/server/db"),
        import("@/server/db/schema"),
      ]);
      if (companyId) {
        await db.delete(schema.companies).where(eq(schema.companies.id, companyId));
      }
      if (otherCompanyId) {
        await db.delete(schema.companies).where(eq(schema.companies.id, otherCompanyId));
      }
    });

    it("enforces seller scope, allows team managers, and allocates strictly distinct numbers under concurrency", async () => {
      const { createServiceOrderFromCrmService, linkErpDocumentToOpportunityService } = await import(
        "@/server/crm/erp-handoff-service"
      );
      const { ForbiddenError } = await import("@/server/dal/context");
      const [{ db }, schema] = await Promise.all([
        import("@/server/db"),
        import("@/server/db/schema"),
      ]);

      const sales1Ctx = {
        kind: "company" as const,
        userId: sales1UserId,
        companyId,
        role: "sales" as const,
        isActingAs: false,
      };
      const sales2Ctx = {
        kind: "company" as const,
        userId: sales2UserId,
        companyId,
        role: "sales" as const,
        isActingAs: false,
      };
      const adminCtx = {
        kind: "company" as const,
        userId: adminUserId,
        companyId,
        role: "admin" as const,
        isActingAs: false,
      };
      const memberCtx = {
        kind: "company" as const,
        userId: memberUserId,
        companyId,
        role: "member" as const,
        isActingAs: false,
      };

      // 1. Vendedor 2 NÃO pode abrir OS na negociação do Vendedor 1
      const denied = await createServiceOrderFromCrmService(
        sales2Ctx,
        { opportunityId: wonOppSales1Id, title: "Tentativa Vendedor 2" },
        "Vendedor 2",
      );
      expect(denied).toMatchObject({ success: false, code: "forbidden" });

      // 2. Vendedor 1 (dono) consegue abrir OS
      const ownRes = await createServiceOrderFromCrmService(
        sales1Ctx,
        { opportunityId: wonOppSales1Id, title: "Instalação inicial" },
        "Vendedor 1",
      );
      expect(ownRes.success).toBe(true);
      if (!ownRes.success) throw new Error("Expected ownRes success");
      expect(ownRes.orderNumber).toBe(1);

      // 3. Admin e Member (crm:manage-team) conseguem abrir OS na negociação do Vendedor 1
      const adminRes = await createServiceOrderFromCrmService(
        adminCtx,
        { opportunityId: wonOppSales1Id, title: "Vistoria Admin" },
        "Admin RF",
      );
      const memberRes = await createServiceOrderFromCrmService(
        memberCtx,
        { opportunityId: wonOppSales1Id, title: "Apoio Member" },
        "Member RF",
      );
      expect(adminRes.success).toBe(true);
      expect(memberRes.success).toBe(true);

      // 4. Concorrência real: 6 aberturas simultâneas devem gerar 6 números distintos e sequenciais
      const concurrentResults = await Promise.all(
        Array.from({ length: 6 }, (_, i) =>
          createServiceOrderFromCrmService(
            i % 2 === 0 ? sales1Ctx : adminCtx,
            {
              opportunityId: wonOppSales1Id,
              title: `OS Concorrente #${i + 1}`,
            },
            `Concorrente ${i + 1}`,
          ),
        ),
      );

      for (const r of concurrentResults) {
        expect(r.success).toBe(true);
      }

      const allNumbers = [
        ownRes.orderNumber,
        adminRes.success ? adminRes.orderNumber : -1,
        memberRes.success ? memberRes.orderNumber : -1,
        ...concurrentResults.map((r) => (r.success ? r.orderNumber : -1)),
      ].sort((a, b) => a - b);

      expect(allNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(new Set(allNumbers).size).toBe(9);

      // 5. Link ERP valida permissão por destino e vínculo ao mesmo cliente
      const [otherClientOs] = await db
        .insert(schema.serviceOrders)
        .values({
          companyId,
          orderNumber: 999,
          code: "OS-2026-0999",
          title: "OS de outro cliente",
          clientId: otherClientId,
          status: "open",
          priority: "normal",
          origin: "manual",
          publicToken: crypto.randomBytes(24).toString("hex"),
        })
        .returning();

      const wrongClientLink = await linkErpDocumentToOpportunityService(sales1Ctx, {
        opportunityId: wonOppSales1Id,
        targetType: "service_order",
        targetId: otherClientOs!.id,
      });
      expect(wrongClientLink).toMatchObject({ success: false, code: "not_found" });

      await expect(
        linkErpDocumentToOpportunityService(sales1Ctx, {
          opportunityId: wonOppSales1Id,
          targetType: "contract",
          targetId: crypto.randomUUID(),
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  },
);
