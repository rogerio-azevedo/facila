import { describe, expect, it } from "vitest";

import {
  canTransitionServiceOrder,
  getAllowedServiceOrderTransitions,
} from "./state-machine";

describe("service order state machine", () => {
  it("allows moving from open to quote_pending or directly to scheduled", () => {
    expect(canTransitionServiceOrder("open", "quote_pending")).toBe(true);
    expect(canTransitionServiceOrder("open", "scheduled")).toBe(true);
    expect(canTransitionServiceOrder("open", "invoiced")).toBe(false);
  });

  it("supports field extra approval and awaiting parts loops from in_progress", () => {
    expect(canTransitionServiceOrder("in_progress", "awaiting_approval")).toBe(true);
    expect(canTransitionServiceOrder("awaiting_approval", "in_progress")).toBe(true);
    expect(canTransitionServiceOrder("in_progress", "awaiting_parts")).toBe(true);
    expect(canTransitionServiceOrder("awaiting_parts", "scheduled")).toBe(true);
  });

  it("blocks self-transitions and leaving invoiced terminal state", () => {
    expect(canTransitionServiceOrder("scheduled", "scheduled")).toBe(false);
    expect(getAllowedServiceOrderTransitions("invoiced")).toEqual([]);
    expect(canTransitionServiceOrder("invoiced", "completed")).toBe(false);
  });

  it("allows reopening a completed order before invoicing", () => {
    expect(canTransitionServiceOrder("completed", "in_progress")).toBe(true);
    expect(canTransitionServiceOrder("completed", "invoiced")).toBe(true);
  });
});
