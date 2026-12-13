import { describe, expect, test } from "vitest";
import { checkBid, compareMandis, logOutcome, waitBreakEven } from "../agent/lib/mandis";

const sahyadri = { name: "Sahyadri", distanceKm: 8, transportCost: 0 };
const nandgaon = { name: "Nandgaon", distanceKm: 40, transportCost: 1500 };

describe("compareMandis", () => {
  test("Dattu's ₹13 at Nandgaon loses to ₹12.5 at Sahyadri", () => {
    const c = compareMandis(1200, [
      { mandi: sahyadri, pricePerKg: 12.5 },
      { mandi: nandgaon, pricePerKg: 13 },
    ]);
    expect(c.best).toBe("Sahyadri");
    expect(c.options[0].net).toBe(15000);
    expect(c.options[1].net).toBe(14100);
    expect(c.options[1].breakEvenPerKg).toBe(13.75);
    expect(c.marginRs).toBe(900);
  });
  test("far mandi wins when the gap is big enough", () => {
    const c = compareMandis(1200, [
      { mandi: sahyadri, pricePerKg: 12.5 },
      { mandi: nandgaon, pricePerKg: 14 },
    ]);
    expect(c.best).toBe("Nandgaon");
    expect(c.options[0].net).toBe(15300);
  });
});

describe("waitBreakEven", () => {
  test("₹12.5 with 10% loss → ₹13.89", () => {
    expect(waitBreakEven(12.5, 0.1)).toBe(13.89);
  });
  test("rejects loss ≥ 1", () => {
    expect(() => waitBreakEven(12.5, 1)).toThrow();
  });
});

describe("checkBid (mandi gate)", () => {
  test("bid ₹10.5 < tripwire ₹11 → sell half", () => {
    const b = checkBid({ bidPerKg: 10.5, tripwirePerKg: 11, kg: 1200, ripeDaysLeft: 3, spoilagePerDay: 0.05 });
    expect(b.decision).toBe("sell_half");
    expect(b.sellNowKg).toBe(600);
    expect(b.rsNow).toBe(6300);
    expect(b.carryBackBreakEvenPerKg).toBe(11.67);
  });
  test("bid at tripwire → sell all", () => {
    expect(checkBid({ bidPerKg: 11, tripwirePerKg: 11, kg: 1200, ripeDaysLeft: 3, spoilagePerDay: 0.05 }).decision).toBe("sell_all");
  });
  test("crop can't wait → sell all even below tripwire", () => {
    expect(checkBid({ bidPerKg: 10, tripwirePerKg: 11, kg: 1200, ripeDaysLeft: 1, spoilagePerDay: 0.05 }).decision).toBe("sell_all");
  });
});

describe("logOutcome", () => {
  test("admits a miss", () => {
    expect(logOutcome(12.5, 12).sentence).toBe("I said ₹12.5, you got ₹12. I was ₹0.5 too high.");
  });
});
