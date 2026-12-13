import { describe, expect, test } from "vitest";
import {
  inferUnitFromMagnitude,
  kgToQuintal,
  parsePriceMessage,
  perKgToPerQuintal,
  perQuintalToPerKg,
  quintalToKg,
  roundToStep,
  toPerKg,
} from "../agent/lib/units";

describe("unit conversion", () => {
  test("quintal ↔ kg", () => {
    expect(quintalToKg(12)).toBe(1200);
    expect(kgToQuintal(1200)).toBe(12);
  });
  test("₹/q ↔ ₹/kg", () => {
    expect(perQuintalToPerKg(1150)).toBe(11.5);
    expect(perKgToPerQuintal(13)).toBe(1300);
    expect(toPerKg(1450, "per_quintal")).toBe(14.5);
    expect(toPerKg(13, "per_kg")).toBe(13);
  });
  test("magnitude inference", () => {
    expect(inferUnitFromMagnitude(13)).toBe("per_kg");
    expect(inferUnitFromMagnitude(1150)).toBe("per_quintal");
  });
  test("display rounding to ₹0.5", () => {
    expect(roundToStep(12.43)).toBe(12.5);
    expect(roundToStep(12.2)).toBe(12);
  });
});

describe("commodity-aware parsing", () => {
  test("trader: onion ₹1,800 modal is onion, not tomato", () => {
    const p = parsePriceMessage("Aaj Sahyadri mandi tomato ₹1,200-1,450 quintal, onion ₹1,800 modal.", "tomato");
    expect(p.mandi).toBe("Sahyadri");
    const tomato = p.quotes.filter((q) => q.commodity === "tomato");
    const onion = p.quotes.filter((q) => q.commodity === "onion");
    expect(tomato).toHaveLength(1);
    expect(tomato[0].min).toBe(1200);
    expect(tomato[0].max).toBe(1450);
    expect(tomato[0].unit).toBe("per_quintal");
    expect(tomato[0].perKg).toEqual({ min: 12, max: 14.5 });
    expect(tomato[0].modal).toBeUndefined();
    expect(onion).toHaveLength(1);
    expect(onion[0].modal).toBe(1800);
    expect(onion[0].perKg.modal).toBe(18);
    // No tomato figure anywhere equals 1,800.
    for (const q of tomato) expect([q.min, q.max, q.modal, q.value]).not.toContain(1800);
  });

  test("neighbour: ₹13 kilo; 40 km and tempo ₹1,500 are not prices", () => {
    const p = parsePriceMessage("Kal Nandgaon mandi mein ₹13 kilo mila, but 40 km door hai, tempo ₹1,500.", "tomato");
    expect(p.mandi).toBe("Nandgaon");
    expect(p.quotes).toHaveLength(1);
    expect(p.quotes[0].commodity).toBe("tomato");
    expect(p.quotes[0].commodityInferred).toBe(true);
    expect(p.quotes[0].unit).toBe("per_kg");
    expect(p.quotes[0].value).toBe(13);
    expect(p.transportCost).toBe(1500);
    expect(p.distanceKm).toBe(40);
  });

  test("onion first, tomato second", () => {
    const p = parsePriceMessage("kanda 1800 modal, tamatar 1200-1400 quintal", "tomato");
    expect(p.quotes.find((q) => q.commodity === "onion")?.modal).toBe(1800);
    expect(p.quotes.find((q) => q.commodity === "tomato")?.min).toBe(1200);
  });

  test("Marathi / Devanagari words", () => {
    const p = parsePriceMessage("सह्याद्री मंडई टोमॅटो ₹1,300 क्विंटल, कांदा ₹1,900", "tomato");
    expect(p.quotes.find((q) => q.commodity === "tomato")?.perKg.value).toBe(13);
    expect(p.quotes.find((q) => q.commodity === "onion")?.perKg.value).toBe(19);
  });

  test("bare per-kg bid with no unit word is inferred by magnitude", () => {
    const p = parsePriceMessage("bid ₹10.5", "tomato");
    expect(p.quotes[0].perKg.value).toBe(10.5);
    expect(p.quotes[0].unitInferred).toBe(true);
  });
});
