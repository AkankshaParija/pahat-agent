import { describe, expect, test } from "vitest";
import { fusePrices } from "../agent/lib/prices";
import type { PriceSource } from "../agent/lib/types";

const now = "2026-11-23T05:45:00+05:30";
const portal: PriceSource = { id: "portal", kind: "portal", mandi: "Sahyadri", commodity: "tomato", unit: "per_quintal", min: 900, max: 1600, modal: 1150, observedAt: "2026-11-21T17:00:00+05:30" };
const trader: PriceSource = { id: "trader", kind: "trader", mandi: "Sahyadri", commodity: "tomato", unit: "per_quintal", min: 1200, max: 1450, observedAt: "2026-11-22T19:00:00+05:30" };
const onion: PriceSource = { id: "onion", kind: "trader", mandi: "Sahyadri", commodity: "onion", unit: "per_quintal", modal: 1800, observedAt: "2026-11-22T19:00:00+05:30" };
const forward: PriceSource = { id: "fwd", kind: "forward", mandi: "Sahyadri", commodity: "tomato", unit: "per_kg", modal: 25, observedAt: "2026-11-23T05:00:00+05:30" };

describe("fusePrices", () => {
  test("day 1: ≈ ₹12.5/kg, tripwire ₹11, yesterday's", () => {
    const f = fusePrices([portal, trader, onion, forward], { commodity: "tomato", mandi: "Sahyadri", now });
    expect(f.estimatePerKg).toBeGreaterThan(12.25);
    expect(f.estimatePerKg).toBeLessThan(12.75);
    expect(f.displayPerKg).toBe(12.5);
    expect(f.tripwirePerKg).toBe(11);
    expect(f.freshestAgeWords).toBe("yesterday's");
    expect(f.stale).toBe(false);
  });

  test("onion and forwards never enter the tomato estimate", () => {
    const f = fusePrices([portal, trader, onion, forward], { commodity: "tomato", mandi: "Sahyadri", now });
    const ids = f.contributions.map((c) => c.id);
    expect(ids).not.toContain("onion");
    expect(ids).not.toContain("fwd");
    expect(f.excluded.map((e) => e.id).sort()).toEqual(["fwd", "onion"]);
  });

  test("staleness: fresher source gets more weight", () => {
    const f = fusePrices([portal, trader], { commodity: "tomato", mandi: "Sahyadri", now });
    const t = f.contributions.find((c) => c.id === "trader")!;
    const p = f.contributions.find((c) => c.id === "portal")!;
    expect(t.share).toBeGreaterThan(p.share);
  });

  test("trader bias shades the trader's figure down", () => {
    const f = fusePrices([trader], { commodity: "tomato", mandi: "Sahyadri", now });
    expect(f.contributions[0].pointPerKg).toBeLessThan(f.contributions[0].rawPointPerKg);
  });

  test("4-day-old data is stale and the band is wider", () => {
    const old = { ...portal, observedAt: "2026-11-19T05:45:00+05:30" };
    const fresh = { ...portal, observedAt: "2026-11-23T05:00:00+05:30" };
    const a = fusePrices([old], { commodity: "tomato", mandi: "Sahyadri", now });
    const b = fusePrices([fresh], { commodity: "tomato", mandi: "Sahyadri", now });
    expect(a.stale).toBe(true);
    expect(a.freshestAgeWords).toBe("4 days old");
    expect(a.band!.highPerKg - a.band!.lowPerKg).toBeGreaterThan(b.band!.highPerKg - b.band!.lowPerKg);
  });

  test("no sources → null estimate, stale", () => {
    const f = fusePrices([forward], { commodity: "tomato", mandi: "Sahyadri", now });
    expect(f.estimatePerKg).toBeNull();
    expect(f.stale).toBe(true);
  });
});
