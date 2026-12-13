import { PARAMS } from "./params";
import { checkSpray, type Harvest, type SprayCheck } from "./spray";
import { atLocal, toIstIso, toMs } from "./time";
import type { Commodity, CropLot, Label, Mandi } from "./types";
import { roundRupees } from "./units";
import type { FusedWeather } from "./weather";

export interface IrrigationAdvice {
  action: "irrigate_today" | "hold";
  reason: string;
  rainProbNext48h: number | null;
  /** Hold is the undo-able choice: he can still irrigate tomorrow. */
  recheck: "evening" | null;
}

/**
 * When unsure, pick the action you can still undo. Not irrigating today can
 * be undone tomorrow; water already in the field can't be taken back.
 */
export function irrigationAdvice(soilDryTop: boolean, weather: FusedWeather | null): IrrigationAdvice {
  const p = weather?.rain48hCoveredMax ?? null;
  if (p != null && p >= PARAMS.weather.holdIrrigationProb) {
    return {
      action: "hold",
      reason: `Rain chance up to ${Math.round(p * 100)}% in the next 2 days. Dry topsoil can wait a day; check again this evening.`,
      rainProbNext48h: p,
      recheck: "evening",
    };
  }
  if (!soilDryTop) {
    return { action: "hold", reason: "Soil is not dry.", rainProbNext48h: p, recheck: "evening" };
  }
  if (p == null) {
    return {
      action: "hold",
      reason: "No rain forecast available. Topsoil is dry: check the soil a hand's depth down; irrigate if it's dry there too. Re-check this evening.",
      rainProbNext48h: null,
      recheck: "evening",
    };
  }
  return { action: "irrigate_today", reason: `Soil is dry and rain chance is only ${Math.round(p * 100)}% in the next 2 days.`, rainProbNext48h: p, recheck: null };
}

export interface PlanAction {
  harvestDay: number | null;
  harvestAt: string | null;
  mandi: string | null;
  spray: { day: number; at: string; crop: Commodity } | null;
  irrigateDay: number | null;
}

export interface PricedPlan extends PlanAction {
  legal: boolean;
  sprayCheck: SprayCheck | null;
  lossFraction: number;
  kgSold: number;
  pricePerKg: number | null;
  transportCost: number;
  netRs: number;
  notes: string[];
}

export interface PlanResult {
  best: PricedPlan;
  /** Best plan for each (harvest day, mandi), sorted by net ₹. */
  alternatives: PricedPlan[];
  enumerated: number;
  illegalDropped: number;
  legal: number;
  /** Every spray slot we tried in the horizon and what the label rules said. */
  spraySlots: { at: string; status: "allowed" | "blocked"; reasons: string[] }[];
  irrigation: IrrigationAdvice;
  pickToday: boolean;
  /** Everything returned is legal: re-checked before returning. */
  allPlansLegal: true;
  all?: PricedPlan[];
}

export interface PlanInput {
  now: string;
  weather: FusedWeather | null;
  label: Label;
  lot: CropLot;
  sprayFor: Commodity | null;
  mandis: { mandi: Mandi; pricePerKg: number | null }[];
  otherHarvests?: { crop: Commodity; day: number }[];
  soilDryTop: boolean;
  horizonDays?: number;
  /** Return every legal plan (for tests). */
  includeAll?: boolean;
}

export function lossFraction(lot: CropLot, day: number, rainBeforeHarvest: boolean): number {
  const over = Math.max(0, day - lot.ripeDaysLeft);
  const f = lot.spoilagePerDay * day + lot.overripePerDay * over + (rainBeforeHarvest ? lot.rainCrackLoss : 0);
  return Math.min(1, Math.max(0, f));
}

function rainBefore(weather: FusedWeather | null, nowMs: number, untilMs: number): boolean {
  if (!weather) return false;
  return weather.hours.some((h) => h.ms >= nowMs && h.ms < untilMs && (h.rainProb ?? 0) >= PARAMS.weather.rainExpectedProb);
}

/**
 * Brute-force every plan over the horizon: harvest day (or none) × mandi ×
 * spray slot (or none) × irrigation day (or none). Plans whose spray breaks a
 * label rule are dropped. The rest are priced in rupees and ranked by:
 *   1. net ₹ from the lot,
 *   2. if a spray is wanted: earliest legal spray,
 *   3. irrigation matching the undo-able advice.
 * The planner never predicts price rises: future days use today's price, so
 * waiting only pays if the farmer believes the price will clear the break-even.
 */
export function planDays(input: PlanInput): PlanResult {
  const H = input.horizonDays ?? PARAMS.planner.horizonDays;
  const nowMs = toMs(input.now);
  const irrigation = irrigationAdvice(input.soilDryTop, input.weather);

  // Harvest options.
  const harvestOpts: { day: number | null; at: number | null }[] = [{ day: null, at: null }];
  for (let d = input.lot.earliestHarvestDay ?? 0; d < H; d++) {
    const start = atLocal(nowMs, d, PARAMS.harvest.startLocalHour);
    const end = atLocal(nowMs, d, PARAMS.harvest.endLocalHour);
    if (end <= nowMs) continue; // too late today
    harvestOpts.push({ day: d, at: Math.max(start, nowMs) });
  }

  // Spray options.
  const sprayOpts: { day: number; at: number }[] = [];
  for (let d = 0; d < H; d++) {
    for (const h of PARAMS.spray.slotsLocalHour) {
      const at = atLocal(nowMs, d, h);
      if (at >= nowMs) sprayOpts.push({ day: d, at });
    }
  }
  const sprayChoices: ({ day: number; at: number } | null)[] = [null, ...sprayOpts];
  const irrigChoices: (number | null)[] = [null, ...Array.from({ length: H }, (_, d) => d)];
  const mandis = input.mandis.filter((m) => m.pricePerKg != null);

  const other: Harvest[] = (input.otherHarvests ?? []).map((h) => ({
    crop: h.crop,
    at: toIstIso(atLocal(nowMs, h.day, PARAMS.harvest.startLocalHour)),
  }));

  // Spray-slot verdicts with the lot picked today (or not at all) for the summary.
  const spraySlots: PlanResult["spraySlots"] = [];

  const legalPlans: PricedPlan[] = [];
  let enumerated = 0;
  let illegal = 0;
  const sprayCache = new Map<string, SprayCheck>();

  for (const hv of harvestOpts) {
    const mandiChoices = hv.day == null ? [null] : mandis;
    for (const m of mandiChoices) {
      for (const sp of sprayChoices) {
        let sc: SprayCheck | null = null;
        if (sp) {
          const harvests: Harvest[] = [...other];
          if (hv.at != null) harvests.push({ crop: input.lot.crop, at: toIstIso(hv.at) });
          const key = `${sp.at}|${hv.at}`;
          sc = sprayCache.get(key) ?? checkSpray({
            crop: input.sprayFor,
            sprayAt: toIstIso(sp.at),
            weather: input.weather,
            label: input.label,
            harvests,
          });
          sprayCache.set(key, sc);
        }
        for (const ir of irrigChoices) {
          enumerated++;
          if (sc && sc.status === "blocked") {
            illegal++;
            continue;
          }
          const notes: string[] = [];
          let loss = 0;
          let kgSold = 0;
          let net = 0;
          let price: number | null = null;
          let transport = 0;
          if (hv.day != null && hv.at != null && m) {
            const rain = rainBefore(input.weather, nowMs, hv.at);
            loss = lossFraction(input.lot, hv.day, rain);
            kgSold = input.lot.kg * (1 - loss);
            price = m.pricePerKg as number;
            transport = m.mandi.transportCost;
            net = roundRupees(kgSold * price - transport);
            if (rain) notes.push("rain may fall on ripe fruit before this picking (cracking risk)");
          } else {
            notes.push("lot not sold within the horizon");
          }
          if (sc) notes.push(...sc.notes);
          legalPlans.push({
            harvestDay: hv.day,
            harvestAt: hv.at != null ? toIstIso(hv.at) : null,
            mandi: m?.mandi.name ?? null,
            spray: sp && input.sprayFor ? { day: sp.day, at: toIstIso(sp.at), crop: input.sprayFor } : null,
            irrigateDay: ir,
            legal: true,
            sprayCheck: sc,
            lossFraction: Math.round(loss * 10000) / 10000,
            kgSold: Math.round(kgSold),
            pricePerKg: price,
            transportCost: transport,
            netRs: net,
            notes,
          });
        }
      }
    }
  }

  const wantIrrig = irrigation.action === "irrigate_today" ? 0 : null;
  const sprayRank = (p: PricedPlan) =>
    input.sprayFor == null ? (p.spray ? 1 : 0) : p.spray ? toMs(p.spray.at) - nowMs : Number.MAX_SAFE_INTEGER;
  const irrigRank = (p: PricedPlan) => (p.irrigateDay === wantIrrig ? 0 : 1);
  legalPlans.sort((a, b) => b.netRs - a.netRs || sprayRank(a) - sprayRank(b) || irrigRank(a) - irrigRank(b));

  // Belt and braces: re-check every plan we return.
  for (const p of legalPlans) {
    if (p.sprayCheck && p.sprayCheck.status !== "allowed") throw new Error("planner bug: illegal plan survived");
  }

  const seen = new Set<string>();
  const alternatives: PricedPlan[] = [];
  for (const p of legalPlans) {
    const k = `${p.harvestDay}|${p.mandi}`;
    if (seen.has(k)) continue;
    seen.add(k);
    alternatives.push(p);
  }

  // Spray slot summary assuming the best plan's harvest.
  const best = legalPlans[0];
  for (const sp of sprayOpts) {
    const harvests: Harvest[] = [...other];
    if (best.harvestAt) harvests.push({ crop: input.lot.crop, at: best.harvestAt });
    const sc = checkSpray({ crop: input.sprayFor, sprayAt: toIstIso(sp.at), weather: input.weather, label: input.label, harvests });
    spraySlots.push({ at: toIstIso(sp.at), status: sc.status, reasons: sc.reasons.map((r) => r.detail) });
  }

  return {
    best,
    alternatives,
    enumerated,
    illegalDropped: illegal,
    legal: legalPlans.length,
    spraySlots,
    irrigation,
    pickToday: best.harvestDay === 0,
    allPlansLegal: true,
    all: input.includeAll ? legalPlans : undefined,
  };
}


export interface FarmerSprayReplan {
  sprayAt: string;
  crop: Commodity;
  /** What the label rules say about his chosen time. He decides; we state the risk once. */
  labelCheck: SprayCheck;
  /** Best harvest that is still legal around his spray. */
  harvest: { day: number | null; at: string | null; mandi: string | null; netRs: number };
  /** Rupees this costs him vs our plan (positive = costs him). */
  costVsPlanRs: number;
  nextHarvestOfCropNotBefore: string;
}

/**
 * "The decision is his": he will spray at `sprayAt` anyway. Re-plan the
 * harvest around it so the label's harvest interval is still respected
 * (pick before spraying, or wait the full interval), and price the change.
 */
export function replanAroundFarmerSpray(input: PlanInput, sprayAtIso: string, crop: Commodity): FarmerSprayReplan {
  const nowMs = toMs(input.now);
  const H = input.horizonDays ?? PARAMS.planner.horizonDays;
  const s = toMs(sprayAtIso);
  const phiMs = input.label.phiDays * 24 * 3600_000;
  const base = planDays(input);
  const other: Harvest[] = (input.otherHarvests ?? []).map((h) => ({ crop: h.crop, at: toIstIso(atLocal(nowMs, h.day, PARAMS.harvest.startLocalHour)) }));

  let best: FarmerSprayReplan["harvest"] = { day: null, at: null, mandi: null, netRs: 0 };
  for (let d = input.lot.earliestHarvestDay ?? 0; d < H; d++) {
    const start = Math.max(atLocal(nowMs, d, PARAMS.harvest.startLocalHour), nowMs);
    if (atLocal(nowMs, d, PARAMS.harvest.endLocalHour) <= nowMs) continue;
    if (crop === input.lot.crop) {
      const gap = start - s;
      if (gap >= 0 && gap < phiMs) continue; // label: no harvest within the interval after spraying
    }
    const rain = rainBefore(input.weather, nowMs, start);
    const loss = lossFraction(input.lot, d, rain);
    for (const m of input.mandis) {
      if (m.pricePerKg == null) continue;
      const net = roundRupees(input.lot.kg * (1 - loss) * m.pricePerKg - m.mandi.transportCost);
      if (net > best.netRs) best = { day: d, at: toIstIso(start), mandi: m.mandi.name, netRs: net };
    }
  }
  const labelCheck = checkSpray({
    crop,
    sprayAt: sprayAtIso,
    weather: input.weather,
    label: input.label,
    harvests: [...other, ...(best.at ? [{ crop: input.lot.crop, at: best.at }] : [])],
  });
  return {
    sprayAt: sprayAtIso,
    crop,
    labelCheck,
    harvest: best,
    costVsPlanRs: base.best.netRs - best.netRs,
    nextHarvestOfCropNotBefore: toIstIso(s + phiMs),
  };
}

export const SLOT_HOURS = { early_morning: 6.5, after_picking: 10.5, evening: 17 } as const;
export type Slot = keyof typeof SLOT_HOURS;
export function slotTime(now: string, day: number, slot: Slot): string {
  return toIstIso(atLocal(toMs(now), day, SLOT_HOURS[slot]));
}
