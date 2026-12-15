import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({
  auth: vi.fn(),
}));

const tableResults = vi.hoisted(() => ({
  queue: [] as unknown[][],
}));

vi.mock("@/server/db", () => {
  function makeBuilder() {
    const result = tableResults.queue.shift() ?? [];
    const promise = Promise.resolve(result);
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise),
      finally: promise.finally.bind(promise),
    };
    return chain;
  }

  return {
    db: {
      select: () => makeBuilder(),
    },
  };
});

import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { loadUnitMapData } from "@/server/maps/unit-map";

describe("loadUnitMapData", () => {
  const adminCtx: CompanyContext = {
    kind: "company",
    userId: "user-admin",
    companyId: "company-1",
    role: "admin",
    isActingAs: false,
  };

  const salesCtx: CompanyContext = {
    kind: "company",
    userId: "user-sales-1",
    companyId: "company-1",
    role: "sales",
    isActingAs: false,
  };

  const technicianCtx: CompanyContext = {
    kind: "company",
    userId: "user-tech-1",
    companyId: "company-1",
    role: "technician",
    isActingAs: false,
  };

  beforeEach(() => {
    tableResults.queue = [];
  });

  it("blocks technician role with ForbiddenError before running any query", async () => {
    await expect(loadUnitMapData(technicianCtx)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("loads all active unit clients and scopes CRM leads for sales role", async () => {
    const now = new Date();
    tableResults.queue = [
      // 1. company
      [{ name: "Unidade Cuiabá", logoUrl: null }],
      // 2. crmSettings
      [{ enabled: true, inactiveClientDays: 90 }],
      // 3. clients (2 ERP clients)
      [
        {
          id: "client-1",
          name: "Farmácia Central",
          tradeName: null,
          personType: "organization",
          phone: "65999990001",
          createdAt: now,
        },
        {
          id: "client-2",
          name: "Mercado Norte",
          tradeName: "Super Norte",
          personType: "organization",
          phone: null,
          createdAt: now,
        },
      ],
      // 4. client addresses
      [
        {
          clientOwnerId: "client-1",
          isPrimary: true,
          street: "Av. Getúlio Vargas",
          number: "100",
          neighborhood: "Centro",
          city: "Cuiabá",
          state: "MT",
          postalCode: "78005000",
          latitude: -15.601,
          longitude: -56.097,
        },
        {
          clientOwnerId: "client-2",
          isPrimary: true,
          street: "Rua das Flores",
          number: "50",
          neighborhood: "Alvorada",
          city: "Cuiabá",
          state: "MT",
          postalCode: "78048000",
          latitude: null,
          longitude: null,
        },
      ],
      // 5. unit reference address
      [{ latitude: -15.6, longitude: -56.09 }],
      // 6. unit contracts
      [
        {
          clientId: "client-1",
          name: "Portaria Remota",
          status: "active",
          startDate: new Date("2022-05-01T00:00:00.000Z"),
        },
      ],
      // 7. recent sales
      [],
      // 8. crmAccounts (1 own lead, 1 other rep's lead, 1 unassigned lead)
      [
        {
          id: "acc-own",
          ownerUserId: "user-sales-1",
          clientId: null,
          name: "Condomínio Solar",
          tradeName: null,
          personType: "organization",
          segment: "Condomínio",
          phone: "65999991111",
        },
        {
          id: "acc-other",
          ownerUserId: "user-sales-2",
          clientId: null,
          name: "Lead de Outro Vendedor",
          tradeName: null,
          personType: "organization",
          segment: null,
          phone: null,
        },
        {
          id: "acc-unassigned",
          ownerUserId: null,
          clientId: null,
          name: "Clínica Vida",
          tradeName: null,
          personType: "organization",
          segment: "Saúde",
          phone: null,
        },
      ],
      // 9. crmLocations
      [
        {
          accountId: "acc-own",
          street: "Av. do CPA",
          number: "1500",
          neighborhood: "Bosque da Saúde",
          city: "Cuiabá",
          state: "MT",
          postalCode: "78050000",
          latitude: -15.58,
          longitude: -56.07,
          geocodeStatus: "resolved",
        },
        {
          accountId: "acc-other",
          street: "Av. Fernando Corrêa",
          number: "200",
          neighborhood: "Coxipó",
          city: "Cuiabá",
          state: "MT",
          postalCode: "78060000",
          latitude: -15.62,
          longitude: -56.05,
          geocodeStatus: "resolved",
        },
        {
          accountId: "acc-unassigned",
          street: "Av. Isaac Póvoas",
          number: "300",
          neighborhood: "Centro",
          city: "Cuiabá",
          state: "MT",
          postalCode: "78045000",
          latitude: -15.598,
          longitude: -56.101,
          geocodeStatus: "resolved",
        },
      ],
      // 10. open opportunities
      [
        {
          id: "opp-1",
          accountId: "acc-own",
          stageId: "stage-prop",
          title: "Implantação Portaria",
        },
      ],
      // 11. stages
      [{ id: "stage-prop", name: "Proposta" }],
      // 12. visits
      [],
      // 13. members
      [
        { userId: "user-sales-1", name: "Ana Vendas", email: "ana@empresa.com" },
        { userId: "user-sales-2", name: "Bruno Vendas", email: "bruno@empresa.com" },
      ],
    ];

    const result = await loadUnitMapData(salesCtx);

    expect(result.companyName).toBe("Unidade Cuiabá");
    expect(result.crmEnabled).toBe(true);
    expect(result.canManageTeam).toBe(false);
    expect(result.canManageClients).toBe(false);

    // Plotted pins: client-1 (contract) + acc-own (lead_negotiation) + acc-unassigned (lead_prospect)
    // acc-other must NOT be visible to user-sales-1
    expect(result.pins.map((p) => p.id).sort()).toEqual([
      "client:client-1",
      "lead:acc-own",
      "lead:acc-unassigned",
    ]);

    const clientPin = result.pins.find((p) => p.id === "client:client-1")!;
    expect(clientPin.category).toBe("client_contract");
    expect(clientPin.hasActiveContract).toBe(true);
    expect(clientPin.contractServices).toEqual(["Portaria Remota"]);
    expect(clientPin.clientSinceIso).toBe("2022-05-01");
    expect(clientPin.npsScore).toBeNull();

    const ownLeadPin = result.pins.find((p) => p.id === "lead:acc-own")!;
    expect(ownLeadPin.category).toBe("lead_negotiation");
    expect(ownLeadPin.openOpportunityStageName).toBe("Proposta");

    const unassignedLeadPin = result.pins.find((p) => p.id === "lead:acc-unassigned")!;
    expect(unassignedLeadPin.category).toBe("lead_prospect");

    // client-2 has address but null coords -> missingCoords with canAutoGeocode = true
    expect(result.missingCoords).toHaveLength(1);
    expect(result.missingCoords[0]!.id).toBe("client:client-2");
    expect(result.missingCoords[0]!.canAutoGeocode).toBe(true);
  });

  it("works gracefully when CRM is disabled and still plots all ERP clients", async () => {
    const now = new Date();
    tableResults.queue = [
      [{ name: "Matriz SP", logoUrl: null }],
      [{ enabled: false, inactiveClientDays: 90 }],
      [
        {
          id: "client-sp",
          name: "Indústria Alfa",
          tradeName: null,
          personType: "organization",
          phone: null,
          createdAt: now,
        },
      ],
      [
        {
          clientOwnerId: "client-sp",
          isPrimary: true,
          street: "Av. Paulista",
          number: "1000",
          neighborhood: "Bela Vista",
          city: "São Paulo",
          state: "SP",
          postalCode: "01310100",
          latitude: -23.5614,
          longitude: -46.6559,
        },
      ],
      [],
      [],
      [],
      // CRM tables still fetched in Promise.all because admin has crm:read, but ignored since enabled=false
      [
        {
          id: "acc-hidden",
          ownerUserId: null,
          clientId: null,
          name: "Lead Oculto",
          tradeName: null,
          personType: "organization",
          segment: null,
          phone: null,
        },
      ],
      [
        {
          accountId: "acc-hidden",
          street: "Av. Brasil",
          number: "10",
          neighborhood: "Jardins",
          city: "São Paulo",
          state: "SP",
          postalCode: "01430000",
          latitude: -23.57,
          longitude: -46.66,
          geocodeStatus: "resolved",
        },
      ],
      [],
      [],
      [],
      [],
    ];

    const result = await loadUnitMapData(adminCtx);

    expect(result.crmEnabled).toBe(false);
    expect(result.pins).toHaveLength(1);
    expect(result.pins[0]!.id).toBe("client:client-sp");
    expect(result.pins[0]!.category).toBe("client_no_contract");
  });

  it("classifies pending_activation as client_onboarding and pending_signature as lead_negotiation without aging into inactive", async () => {
    const oldCreatedAt = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    tableResults.queue = [
      [{ name: "Porter Vitória", logoUrl: null }],
      [{ enabled: true, inactiveClientDays: 90 }],
      [
        {
          id: "client-vizzo",
          name: "VIZZO EMPREENDIMENTO",
          tradeName: null,
          personType: "organization",
          phone: null,
          createdAt: oldCreatedAt,
        },
        {
          id: "client-signing",
          name: "Edifício Assinando",
          tradeName: null,
          personType: "organization",
          phone: null,
          createdAt: oldCreatedAt,
        },
        {
          id: "client-suspended",
          name: "Condomínio Suspenso",
          tradeName: null,
          personType: "organization",
          phone: null,
          createdAt: oldCreatedAt,
        },
      ],
      [
        {
          clientOwnerId: "client-vizzo",
          isPrimary: true,
          street: "Rua A",
          number: "35",
          neighborhood: "Mata da Praia",
          city: "Vitória",
          state: "ES",
          postalCode: "29066150",
          latitude: -20.27438,
          longitude: -40.30004,
        },
        {
          clientOwnerId: "client-signing",
          isPrimary: true,
          street: "Rua B",
          number: "10",
          neighborhood: "Praia do Canto",
          city: "Vitória",
          state: "ES",
          postalCode: "29055000",
          latitude: -20.295,
          longitude: -40.295,
        },
        {
          clientOwnerId: "client-suspended",
          isPrimary: true,
          street: "Rua C",
          number: "20",
          neighborhood: "Centro",
          city: "Vitória",
          state: "ES",
          postalCode: "29010000",
          latitude: -20.319,
          longitude: -40.337,
        },
      ],
      [],
      [
        {
          clientId: "client-vizzo",
          name: "Portaria Remota",
          status: "pending_activation",
          startDate: new Date("2026-01-01T00:00:00.000Z"),
        },
        {
          clientId: "client-signing",
          name: "Controle de Acesso",
          status: "pending_signature",
          startDate: new Date("2026-02-01T00:00:00.000Z"),
        },
        {
          clientId: "client-suspended",
          name: "Manutenção",
          status: "suspended",
          startDate: new Date("2024-01-01T00:00:00.000Z"),
        },
      ],
      [],
      [],
      [],
      [],
      [],
      [],
      [],
    ];

    const result = await loadUnitMapData(adminCtx);
    const byId = new Map(result.pins.map((p) => [p.id, p]));

    expect(byId.get("client:client-vizzo")?.category).toBe("client_onboarding");
    expect(byId.get("client:client-vizzo")?.isInactiveClient).toBe(false);
    expect(byId.get("client:client-vizzo")?.hasPendingActivationContract).toBe(true);
    expect(byId.get("client:client-vizzo")?.contractServices).toEqual(["Portaria Remota"]);
    expect(byId.get("client:client-vizzo")?.clientSinceIso).toBe("2026-01-01");

    expect(byId.get("client:client-signing")?.category).toBe("lead_negotiation");
    expect(byId.get("client:client-signing")?.isInactiveClient).toBe(false);
    expect(byId.get("client:client-signing")?.hasPendingSignatureContract).toBe(true);

    expect(byId.get("client:client-suspended")?.category).toBe("client_no_contract");
    expect(byId.get("client:client-suspended")?.isInactiveClient).toBe(false);
    expect(byId.get("client:client-suspended")?.hasSuspendedContract).toBe(true);
  });
});
