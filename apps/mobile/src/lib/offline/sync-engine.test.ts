import { generateClientMutationId } from "./sync-engine";

describe("mobile offline sync engine helpers", () => {
  it("generates unique idempotent clientMutationId tokens", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const id = generateClientMutationId();
      expect(id.startsWith("mob-")).toBe(true);
      expect(id.length).toBeGreaterThanOrEqual(16);
      ids.add(id);
    }
    expect(ids.size).toBe(50);
  });
});
