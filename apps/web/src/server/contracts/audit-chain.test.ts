import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

import { computeContractEventHash } from "@/server/dal/contract-document-events";
import { verifyAuditEventChainIntegrity } from "@/server/contracts/signature-engine-service";
import { can } from "@/server/policies";
import type { CompanyContext } from "@/server/dal/context";

describe("contract audit hash chain & RBAC", () => {
  it("valida cadeia íntegra e detecta adulteração em qualquer evento", () => {
    const docId = "00000000-0000-0000-0000-000000000001";
    const t1 = new Date("2026-12-13T15:00:00.000Z");
    const t2 = new Date("2026-12-13T15:05:00.000Z");

    const hash1 = computeContractEventHash({
      previousEventHash: null,
      documentId: docId,
      signerId: null,
      eventType: "frozen",
      actorType: "internal_user",
      actorLabel: "Admin",
      summary: "Documento congelado",
      ipAddress: "10.0.0.1",
      occurredAtIso: t1.toISOString(),
      metadataJson: null,
    });

    const hash2 = computeContractEventHash({
      previousEventHash: hash1,
      documentId: docId,
      signerId: "00000000-0000-0000-0000-000000000099",
      eventType: "signed",
      actorType: "signer",
      actorLabel: "Cliente",
      summary: "Cliente assinou",
      ipAddress: "187.0.0.2",
      occurredAtIso: t2.toISOString(),
      metadataJson: { method: "email_otp" },
    });

    const validChain = [
      {
        documentId: docId,
        signerId: null,
        eventType: "frozen",
        actorType: "internal_user",
        actorLabel: "Admin",
        summary: "Documento congelado",
        ipAddress: "10.0.0.1",
        occurredAt: t1,
        metadataJson: null,
        previousEventHash: null,
        eventHash: hash1,
      },
      {
        documentId: docId,
        signerId: "00000000-0000-0000-0000-000000000099",
        eventType: "signed",
        actorType: "signer",
        actorLabel: "Cliente",
        summary: "Cliente assinou",
        ipAddress: "187.0.0.2",
        occurredAt: t2,
        metadataJson: { method: "email_otp" },
        previousEventHash: hash1,
        eventHash: hash2,
      },
    ];

    expect(verifyAuditEventChainIntegrity(validChain)).toBe(true);

    const tampered = [
      validChain[0]!,
      { ...validChain[1]!, summary: "Cliente assinou (alterado retroativamente)" },
    ];
    expect(verifyAuditEventChainIntegrity(tampered)).toBe(false);
  });

  it("respeita RBAC: vendedor acompanha/cobra assinatura mas não altera modelos nem configurações", () => {
    const makeCtx = (role: CompanyContext["role"]): CompanyContext => ({
      kind: "company",
      userId: "u1",
      companyId: "c1",
      role,
      isActingAs: false,
    });

    expect(can(makeCtx("sales"), "contract-documents:follow-up")).toBe(true);
    expect(can(makeCtx("sales"), "contract-templates:manage")).toBe(false);
    expect(can(makeCtx("sales"), "contract-documents:manage")).toBe(false);
    expect(can(makeCtx("sales"), "contract-settings:manage")).toBe(false);

    expect(can(makeCtx("technician"), "contract-documents:follow-up")).toBe(false);
    expect(can(makeCtx("technician"), "contract-documents:read")).toBe(false);

    expect(can(makeCtx("member"), "contract-templates:manage")).toBe(true);
    expect(can(makeCtx("member"), "contract-documents:manage")).toBe(true);
    expect(can(makeCtx("member"), "contract-settings:manage")).toBe(false);

    expect(can(makeCtx("admin"), "contract-settings:manage")).toBe(true);
  });
});
