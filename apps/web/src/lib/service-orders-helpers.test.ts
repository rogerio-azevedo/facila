import { describe, expect, it } from "vitest";

import {
  buildWhatsAppShareUrl,
  computeSlaState,
  formatServiceOrderCode,
  SEGMENT_PACK_DEFINITIONS,
} from "./service-orders-helpers";

describe("service-orders-helpers", () => {
  it("formats sequential OS codes cleanly", () => {
    expect(formatServiceOrderCode(1)).toBe("OS-0001");
    expect(formatServiceOrderCode(1245)).toBe("OS-1245");
  });

  it("computes SLA semaphore states accurately", () => {
    const now = new Date("2026-12-08T12:00:00Z");
    expect(computeSlaState(new Date("2026-12-08T11:00:00Z"), "open", now)).toBe("breached");
    expect(computeSlaState(new Date("2026-12-08T13:30:00Z"), "scheduled", now)).toBe("warning");
    expect(computeSlaState(new Date("2026-12-08T18:00:00Z"), "in_progress", now)).toBe("ok");
    expect(computeSlaState(new Date("2026-12-08T10:00:00Z"), "completed", now)).toBe("completed");
  });

  it("builds zero-cost wa.me links with normalized Brazilian phone", () => {
    const url = buildWhatsAppShareUrl("(65) 99988-7766", "Olá teste");
    expect(url).toBe("https://wa.me/5565999887766?text=Ol%C3%A1%20teste");
  });

  it("exposes 5 valid segment packs including security_monitoring", () => {
    expect(SEGMENT_PACK_DEFINITIONS).toHaveLength(5);
    const sec = SEGMENT_PACK_DEFINITIONS.find((p) => p.key === "security_monitoring");
    expect(sec?.types.length).toBeGreaterThanOrEqual(4);
    expect(sec?.checklists.length).toBeGreaterThanOrEqual(2);
  });
});
