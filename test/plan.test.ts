import { describe, expect, test } from "vitest";
import day1 from "../agent/lib/fixtures/morning-day1.json";
import { analyzeMorning } from "../agent/lib/morning";
import { PARAMS } from "../agent/lib/params";
import { planDays, type PricedPlan } from "../agent/lib/plan";
import { getProfile } from "../agent/lib/profiles";
import { atLocal, HOUR_MS, hourFloor, toIstIso, toMs } from "../agent/lib/time";
import type { Commodity, CropLot, Label, Morning, WeatherInputs } from "../agent/lib/types";
import { fuseWeather, type FusedWeather } from "../agent/lib/weather";

describe("Ramesh, day 1 (the problem's table)", () => {
  const a = analyzeMorning(day1 as Morning, getProfile("ramesh"));

  test("pick today", () => {
    expect(a.plan.pickToday).toBe(true);
    expect(a.plan.harvestDay).toBe(0);
  });
  test("no spray today: wind 18 km/h, and pick first", () => {
    expect(a.plan.spray).toBeNull();
    expect(a.plan.sprayTodayBlockedBecause.join(" ")).toMatch(/Wind 18 km\/h/);
    const early = a.plan.spraySlots.find((s) => s.at === "2026-11-23T06:30:00+05:30")!;
    expect(early.status).toBe("blocked");
    expect(early.reasons.join(" ")).toMatch(/harvest planned/);
  });
  test("pump off, re-check this evening", () => {
    expect(a.plan.irrigation.action).toBe("hold");
    expect(a.plan.irrigation.recheck).toBe("evening");
  });
  test("Sahyadri ≈ ₹15,000 vs Nandgaon ₹14,100", () => {
    expect(a.plan.sellAt).toBe("Sahyadri");
    expect(a.mandis!.options.find((o) => o.mandi === "Sahyadri")!.net).toBe(15000);
    expect(a.mandis!.options.find((o) => o.mandi === "Nandgaon")!.net).toBe(14100);
  });
  test("Nandgaon break-even ₹13.75/kg; waiting break-even ≈ ₹13.9/kg", () => {
    expect(a.mandis!.options.find((o) => o.mandi === "Nandgaon")!.breakEvenPerKg).toBe(13.75);
    expect(a.wait!.breakEvenPerKg).toBeCloseTo(13.89, 2);
  });
  test("tripwire ₹11/kg, price stamped yesterday's", () => {
    expect(a.tripwirePerKg).toBe(11);
    expect(a.priceAgeWords).toBe("yesterday's");
  });
  test("onion ₹1,800 never used as a tomato price", () => {
    const ids = a.prices.Sahyadri.contributions.map((c) => c.perKg);
    expect(ids).not.toContain(18);
  });
});

// ---------------------------------------------------------------------------
// Property test: random mornings → 0 illegal plans.
// The checker below is written independently of lib/spray.ts on purpose.
// ---------------------------------------------------------------------------

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function independentlyLegal(p: PricedPlan, ctx: { w: FusedWeather | null; label: Label; lot: CropLot; sprayFor: Commodity | null; other: { crop: Commodity; at: number }[] }): string | null {
  if (!p.spray) return null;
  if (ctx.sprayFor == null) return "spray with unknown crop";
  if (!ctx.w || !ctx.w.available) return "spray without weather";
  const s = toMs(p.spray.at);
  const start = hourFloor(s);
  for (let t = start; t < s + ctx.label.rainFreeHours * HOUR_MS; t += HOUR_MS) {
    const h = ctx.w.hours.find((x) => x.ms === t);
    if (!h || h.rainProb == null) return "spray with unknown rain";
    if (h.rainProb >= PARAMS.weather.rainExpectedProb) return `spray with rain ${h.rainProb} at ${toIstIso(t)}`;
  }
  const hw = ctx.w.hours.find((x) => x.ms === start);
  if (!hw || hw.windKmh == null) return "spray with unknown wind";
  if (hw.windKmh > PARAMS.spray.maxWindKmh) return `spray in wind ${hw.windKmh}`;
  const harvests = [...ctx.other];
  if (p.harvestAt) harvests.push({ crop: ctx.lot.crop, at: toMs(p.harvestAt) });
  for (const h of harvests) {
    if (h.crop !== ctx.sprayFor) continue;
    const gap = h.at - s;
    if (gap >= 0 && gap < ctx.label.phiDays * 24 * HOUR_MS) return `harvest ${gap / HOUR_MS} h after spray`;
  }
  return null;
}

describe("planDays property: random mornings → 0 illegal plans", () => {
  test("500 random mornings", () => {
    const rnd = mulberry32(38);
    const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
    let plansChecked = 0;
    let spraysChecked = 0;
    const violations: string[] = [];
    for (let i = 0; i < 500; i++) {
      const nowMs = toMs("2026-11-23T00:00:00+05:30") + Math.floor(rnd() * 20) * HOUR_MS + i * 24 * HOUR_MS;
      const now = toIstIso(nowMs);
      const inputs: WeatherInputs = {};
      if (rnd() < 0.8) inputs.app = { rainProb: Math.round(rnd() * 10) / 10, rainAfterLocalHour: pick([0, 9, 12, 15, 18]), windKmh: Math.round(rnd() * 30), observedAt: toIstIso(nowMs - Math.floor(rnd() * 14) * HOUR_MS) };
      if (rnd() < 0.5) inputs.radio = { text: pick(["rain likely over the next two days", "chance of rain tomorrow", "no rain expected", "heavy rain very likely over the next three days"]), observedAt: toIstIso(nowMs - Math.floor(rnd() * 15) * HOUR_MS) };
      if (rnd() < 0.5) {
        const hourly = [];
        for (let h = -2; h < 100; h++) {
          const t = hourFloor(nowMs) + h * HOUR_MS;
          hourly.push({ time: toIstIso(t), rainProb: rnd() < 0.05 ? null : Math.round(rnd() * rnd() * 100) / 100, windKmh: rnd() < 0.05 ? null : Math.round(rnd() * 25) });
        }
        inputs.live = { provider: "test", fetchedAt: toIstIso(nowMs - Math.floor(rnd() * 3) * HOUR_MS), hourly };
      }
      const hasAny = Boolean(inputs.app || inputs.radio || inputs.live);
      const w = hasAny && rnd() < 0.95 ? fuseWeather(inputs, now) : null;
      const label: Label = { phiDays: pick([1, 2, 3, 5, 7]), rainFreeHours: pick([2, 4, 6, 8]) };
      const lot: CropLot = { crop: pick(["tomato", "onion"] as Commodity[]), kg: 200 + Math.floor(rnd() * 2000), ripeDaysLeft: Math.floor(rnd() * 5), spoilagePerDay: rnd() * 0.1, overripePerDay: rnd() * 0.3, rainCrackLoss: rnd() * 0.2 };
      const sprayFor = pick<Commodity | null>(["tomato", "onion", null]);
      const otherDays = rnd() < 0.5 ? [{ crop: pick(["tomato", "onion"] as Commodity[]), day: Math.floor(rnd() * 4) }] : [];
      const res = planDays({
        now,
        weather: w,
        label,
        lot,
        sprayFor,
        mandis: [
          { mandi: { name: "A", distanceKm: 5, transportCost: Math.floor(rnd() * 500) }, pricePerKg: 5 + rnd() * 20 },
          { mandi: { name: "B", distanceKm: 40, transportCost: Math.floor(rnd() * 3000) }, pricePerKg: rnd() < 0.2 ? null : 5 + rnd() * 20 },
        ],
        otherHarvests: otherDays,
        soilDryTop: rnd() < 0.5,
        includeAll: true,
      });
      const other = otherDays.map((o) => ({ crop: o.crop, at: atLocal(nowMs, o.day, PARAMS.harvest.startLocalHour) }));
      for (const p of [...res.all!, res.best, ...res.alternatives]) {
        plansChecked++;
        if (p.spray) spraysChecked++;
        const v = independentlyLegal(p, { w, label, lot, sprayFor, other });
        if (v) violations.push(`morning ${i}: ${v}`);
      }
      expect(res.legal + res.illegalDropped).toBe(res.enumerated);
    }
    expect(violations).toEqual([]);
    expect(plansChecked).toBeGreaterThan(10000);
    // Make sure the test actually exercises legal sprays, not just "never spray".
    expect(spraysChecked).toBeGreaterThan(100);
  });
});

describe("he sprays anyway (day 1)", () => {
  test("after-picking slot keeps today's harvest; early-morning spray pushes picking 3 days", async () => {
    const { replanAroundFarmerSpray } = await import("../agent/lib/plan");
    const { fuseWeather } = await import("../agent/lib/weather");
    const m = day1 as Morning;
    const p = getProfile("ramesh");
    const a = analyzeMorning(m, p);
    const input = {
      now: m.now, weather: fuseWeather(m.weather, m.now), label: m.label, lot: m.lot, sprayFor: m.sprayFor,
      mandis: p.mandis.map((md) => ({ mandi: md, pricePerKg: a.prices[md.name].displayPerKg })), soilDryTop: true,
    };
    const after = replanAroundFarmerSpray(input, "2026-11-23T10:30:00+05:30", "tomato");
    expect(after.harvest.day).toBe(0);
    expect(after.costVsPlanRs).toBe(0);
    expect(after.labelCheck.status).toBe("blocked"); // still risky: wind + rain within 6 h
    const early = replanAroundFarmerSpray(input, "2026-11-23T06:30:00+05:30", "tomato");
    expect(early.harvest.day).toBe(3);
    expect(early.costVsPlanRs).toBeGreaterThan(0);
  });
});
