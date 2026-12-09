import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    const err = new Error(`NEXT_REDIRECT:${url}`) as Error & { digest: string };
    err.digest = `NEXT_REDIRECT;push;${url};307;`;
    throw err;
  }),
}));

const isolatedDbUrl = process.env.FACILA_ISOLATED_TEST_DB_URL;

describe.skipIf(!isolatedDbUrl)(
  "Clientes — cadastro, duplicidade Drizzle 0.45 e permissões em ambiente isolado",
  () => {
    let companyId: string;
    let adminUserId: string;
    let technicianUserId: string;

    beforeAll(async () => {
      process.env.DATABASE_URL = isolatedDbUrl!;
      const { db } = await import("@/server/db");
      const { companies, companyMembers, users } = await import("@/server/db/schema");

      const [company] = await db
        .insert(companies)
        .values({ name: "Empresa Teste Clientes", slug: `clientes-test-${Date.now()}` })
        .returning();
      companyId = company.id;

      const [admin] = await db
        .insert(users)
        .values({ name: "Admin Teste", email: `admin-cli-${Date.now()}@test.local` })
        .returning();
      adminUserId = admin.id;

      const [technician] = await db
        .insert(users)
        .values({ name: "Técnico Teste", email: `tech-cli-${Date.now()}@test.local` })
        .returning();
      technicianUserId = technician.id;

      await db.insert(companyMembers).values([
        { companyId, userId: adminUserId, role: "admin" },
        { companyId, userId: technicianUserId, role: "technician" },
      ]);
    });

    async function mockSession(role: "admin" | "technician") {
      const { auth } = await import("@/server/auth");
      vi.mocked(auth).mockResolvedValue({
        user: {
          id: role === "admin" ? adminUserId : technicianUserId,
          platformRole: "user",
          activeCompanyId: companyId,
          companyRole: role,
          isActingAs: false,
        },
      } as never);
    }

    function baseAddressPayload() {
      return {
        street: "Rua das Palmeiras",
        number: "120",
        complement: "",
        neighborhood: "Centro",
        city: "Cuiabá",
        state: "MT",
        postalCode: "78005000",
        codMunicipioIbge: "5103403",
        latitude: -15.601,
        longitude: -56.097,
        ownerType: "client" as const,
        type: "main" as const,
      };
    }

    it("cadastra cliente PF e PJ novos com endereço e redireciona para /clients", async () => {
      await mockSession("admin");
      const { createClientWithAddressAction } = await import("@/actions/clients");
      const { db } = await import("@/server/db");
      const { addresses, clients } = await import("@/server/db/schema");

      await expect(
        createClientWithAddressAction({
          client: {
            name: "João da Silva",
            personType: "individual",
            document: "52998224725",
            legalName: "João da Silva",
            tradeName: "",
            stateRegistration: "",
            icmsTaxpayerIndicator: "non_taxpayer",
            municipalRegistration: "",
            taxRegime: "",
            governmentEntityType: "",
            email: "",
            financialEmail: "",
            billingEmails: "",
            batchBillingEnabled: true,
            defaultPaymentMethod: "",
            defaultIssuerId: "",
            defaultBankAccountId: "",
            phone: "",
          },
          address: baseAddressPayload(),
        }),
      ).rejects.toThrow("NEXT_REDIRECT:/clients");

      await expect(
        createClientWithAddressAction({
          client: {
            name: "Acme Serviços",
            personType: "organization",
            document: "11222333000181",
            legalName: "ACME SERVICOS LTDA",
            tradeName: "Acme Serviços",
            stateRegistration: "",
            icmsTaxpayerIndicator: "non_taxpayer",
            municipalRegistration: "12345",
            taxRegime: "simples_nacional",
            governmentEntityType: "",
            email: "cobranca@acme.com.br",
            financialEmail: "financeiro@acme.com.br",
            billingEmails: "a@acme.com.br, b@acme.com.br",
            batchBillingEnabled: true,
            defaultPaymentMethod: "boleto",
            defaultIssuerId: "",
            defaultBankAccountId: "",
            phone: "65999990000",
          },
          address: baseAddressPayload(),
        }),
      ).rejects.toThrow("NEXT_REDIRECT:/clients");

      const persistedClients = await db
        .select()
        .from(clients)
        .where(eq(clients.companyId, companyId));
      const persistedAddresses = await db
        .select()
        .from(addresses)
        .where(eq(addresses.companyId, companyId));

      expect(persistedClients).toHaveLength(2);
      expect(persistedAddresses).toHaveLength(2);
    });

    it("retorna erro amigável no campo document (sem crash 500) ao cadastrar CPF/CNPJ duplicado ou arquivado", async () => {
      await mockSession("admin");
      const { createClientWithAddressAction, updateClientWithAddressAction } = await import(
        "@/actions/clients"
      );
      const { db } = await import("@/server/db");
      const { clients } = await import("@/server/db/schema");

      // Duplicidade direta de CPF já cadastrado (erro real DrizzleQueryError -> cause.code = 23505)
      const duplicateResult = await createClientWithAddressAction({
        client: {
          name: "João Repetido",
          personType: "individual",
          document: "52998224725",
          legalName: "João Repetido",
          icmsTaxpayerIndicator: "non_taxpayer",
          billingEmails: "",
          batchBillingEnabled: true,
        },
        address: baseAddressPayload(),
      });

      expect(duplicateResult.errors?.client?.document?.[0]).toContain("CPF/CNPJ");
      expect(duplicateResult.errors?.form?.[0]).toContain("Documento já cadastrado");

      // Arquiva o cliente PF e confirma que re-cadastrar o mesmo CPF também devolve erro amigável
      const [pfClient] = await db
        .select()
        .from(clients)
        .where(and(eq(clients.companyId, companyId), eq(clients.document, "52998224725")));
      await db
        .update(clients)
        .set({ archivedAt: new Date() })
        .where(eq(clients.id, pfClient!.id));

      const archivedDupResult = await createClientWithAddressAction({
        client: {
          name: "João Novo",
          personType: "individual",
          document: "52998224725",
          legalName: "João Novo",
          icmsTaxpayerIndicator: "non_taxpayer",
          billingEmails: "",
          batchBillingEnabled: true,
        },
        address: baseAddressPayload(),
      });

      expect(archivedDupResult.errors?.client?.document?.[0]).toContain("arquivados");

      // Atualização de cliente PJ tentando usar o CPF já existente também devolve erro amigável
      const [pjClient] = await db
        .select()
        .from(clients)
        .where(and(eq(clients.companyId, companyId), eq(clients.document, "11222333000181")));

      const updateDupResult = await updateClientWithAddressAction(pjClient!.id, {
        client: {
          name: "Acme Atualizada",
          personType: "individual",
          document: "52998224725",
          legalName: "Acme Atualizada",
          icmsTaxpayerIndicator: "non_taxpayer",
          billingEmails: "",
          batchBillingEnabled: true,
        },
        address: baseAddressPayload(),
      });

      expect(updateDupResult.errors?.client?.document?.[0]).toContain("CPF/CNPJ");
    });

    it("retorna erro amigável para técnico sem clients:manage e para FK inválida", async () => {
      const { createClientWithAddressAction } = await import("@/actions/clients");

      // Técnico não possui clients:manage
      await mockSession("technician");
      const forbiddenResult = await createClientWithAddressAction({
        client: {
          name: "Cliente Novo",
          personType: "individual",
          document: "11144477735",
          legalName: "Cliente Novo",
          icmsTaxpayerIndicator: "non_taxpayer",
          billingEmails: "",
          batchBillingEnabled: true,
        },
        address: baseAddressPayload(),
      });
      expect(forbiddenResult.errors?.form?.[0]).toContain("permissão");

      // Admin com defaultIssuerId inexistente (violação FK 23503)
      await mockSession("admin");
      const fkResult = await createClientWithAddressAction({
        client: {
          name: "Cliente FK",
          personType: "individual",
          document: "11144477735",
          legalName: "Cliente FK",
          icmsTaxpayerIndicator: "non_taxpayer",
          billingEmails: "",
          batchBillingEnabled: true,
          defaultIssuerId: "00000000-0000-4000-8000-000000000099",
        },
        address: baseAddressPayload(),
      });
      expect(fkResult.errors?.form?.[0]).toContain("emissor ou a conta bancária");
    });
  },
);
