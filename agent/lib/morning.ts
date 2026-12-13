import { compareMandis, waitBreakEven, type MandiComparison } from "./mandis";
import { PARAMS } from "./params";
import { planDays, type PlanResult } from "./plan";
import { fusePrices, type FusedPrice } from "./prices";
import type { LiveForecast, Morning, PriceSource, Profile } from "./types";
import { parsePriceMessage } from "./units";
import { fuseWeather, type FusedWeather } from "./weather";

export interface MorningAnalysis {
  farmer: { id: string; name: string; lang: Profile["lang"] };
  now: string;
  crop: string;
  kg: number;
  weather: {
    available: boolean;
    windNowKmh: number | null;
    windows: FusedWeather["windows"];
    disagreements: string[];
    sourcesUsed: FusedWeather["sourcesUsed"];
    sourcesIgnored: FusedWeather["sourcesIgnored"];
    errors: string[];
  };
  prices: Record<string, Omit<FusedPrice, "contributions"> & { contributions: { id: string; kind: string; ageWords: string; perKg: number; share: number }[] }>;
  mandis: MandiComparison | null;
  wait: { days: number; lossFraction: number; breakEvenPerKg: number; todayPerKg: number } | null;
  tripwirePerKg: number | null;
  priceAgeWords: string | null;
  pricesStale: boolean;
  plan: {
    pickToday: boolean;
    harvestDay: number | null;
    harvestAt: string | null;
    sellAt: string | null;
    netRs: number;
    spray: PlanResult["best"]["spray"];
    sprayFor: string | null;
    sprayTodayBlockedBecause: string[];
    spraySlots: PlanResult["spraySlots"];
    irrigation: PlanResult["irrigation"];
    enumerated: number;
    illegalDropped: number;
    alternatives: { harvestDay: number | null; mandi: string | null; netRs: number; lossFraction: number }[];
    notes: string[];
  };
  parsed: { text: string; quotes: ReturnType<typeof parsePriceMessage>["quotes"]; ignored: ReturnType<typeof parsePriceMessage>["ignored"] }[];
  forwards: string[];
  assumptions: string[];
}

/** Turn raw messages into price sources (commodity-aware). */
export function sourcesFromMessages(m: Morning): PriceSource[] {
  const out: PriceSource[] = [];
  (m.messages ?? []).forEach((msg, i) => {
    const parsed = parsePriceMessage(msg.text, m.lot.crop);
    parsed.quotes.forEach((q, j) => {
      if (!q.mandi) return;
      out.push({
        id: `${msg.kind}-${i}-${j}`,
        kind: msg.kind,
        mandi: q.mandi,
        commodity: q.commodity,
        unit: q.unit,
        min: q.min,
        max: q.max,
        modal: q.modal ?? q.value,
        observedAt: msg.observedAt,
        text: msg.text,
      });
    });
  });
  return out;
}

/**
 * Run the whole engine for one morning. Returns numbers and verdicts only,
 * no language: the agent words them in Marathi, Hindi or English.
 */
export function analyzeMorning(m: Morning, profile: Profile, live?: LiveForecast | null): MorningAnalysis {
  const weatherInputs = { ...m.weather, live: live ?? m.weather.live ?? null };
  const hasAny = Boolean(weatherInputs.app || weatherInputs.radio || weatherInputs.live);
  const weather = hasAny ? fuseWeather(weatherInputs, m.now) : null;

  const parsed = (m.messages ?? []).map((msg) => {
    const p = parsePriceMessage(msg.text, m.lot.crop);
    return { text: msg.text, quotes: p.quotes, ignored: p.ignored };
  });
  const sources = [...m.prices, ...sourcesFromMessages(m)];

  const prices: MorningAnalysis["prices"] = {};
  for (const md of profile.mandis) {
    const f = fusePrices(sources, { commodity: m.lot.crop, mandi: md.name, now: m.now });
    prices[md.name] = {
      ...f,
      contributions: f.contributions.map((c) => ({ id: c.id, kind: c.kind, ageWords: c.ageWords, perKg: Math.round(c.pointPerKg * 100) / 100, share: Math.round(c.share * 100) / 100 })),
    };
  }

  const priced = profile.mandis
    .map((md) => ({ mandi: md, pricePerKg: prices[md.name].displayPerKg }))
    .filter((x): x is { mandi: typeof x.mandi; pricePerKg: number } => x.pricePerKg != null);

  const mandis = priced.length
    ? compareMandis(
        m.lot.kg,
        priced.map((p) => ({
          ...p,
          priceNote: prices[p.mandi.name].contributions.length === 1 ? `one report (${prices[p.mandi.name].contributions[0].kind}), ${prices[p.mandi.name].freshestAgeWords}` : undefined,
        })),
      )
    : null;

  const plan = planDays({
    now: m.now,
    weather,
    label: m.label,
    lot: m.lot,
    sprayFor: m.sprayFor,
    mandis: profile.mandis.map((md) => ({ mandi: md, pricePerKg: prices[md.name].displayPerKg })),
    otherHarvests: m.plannedHarvests,
    soilDryTop: m.soil.dryTop,
  });

  const home = prices[profile.homeMandi];
  const bestPrice = mandis ? mandis.options[0].pricePerKg : null;
  const waitDays = 2;
  const waitLoss = Math.min(0.99, m.lot.spoilagePerDay * waitDays);
  const wait = bestPrice != null ? { days: waitDays, lossFraction: waitLoss, breakEvenPerKg: waitBreakEven(bestPrice, waitLoss), todayPerKg: bestPrice } : null;

  const today = plan.spraySlots.filter((s) => s.at.slice(0, 10) === m.now.slice(0, 10));
  const blockedToday = [...new Set(today.filter((s) => s.status === "blocked").flatMap((s) => s.reasons))];

  return {
    farmer: { id: profile.id, name: profile.name, lang: profile.lang },
    now: m.now,
    crop: m.lot.crop,
    kg: m.lot.kg,
    weather: {
      available: Boolean(weather?.available),
      windNowKmh: weather?.windNowKmh ?? null,
      windows: weather?.windows ?? [],
      disagreements: weather?.disagreements ?? [],
      sourcesUsed: weather?.sourcesUsed ?? [],
      sourcesIgnored: weather?.sourcesIgnored ?? [],
      errors: [...(m.weather.errors ?? []), ...(weather ? [] : ["no weather source available"])],
    },
    prices,
    mandis,
    wait,
    tripwirePerKg: mandis && mandis.best === profile.homeMandi ? home.tripwirePerKg : prices[mandis?.best ?? profile.homeMandi]?.tripwirePerKg ?? null,
    priceAgeWords: home.freshestAgeWords,
    pricesStale: home.stale,
    plan: {
      pickToday: plan.pickToday,
      harvestDay: plan.best.harvestDay,
      harvestAt: plan.best.harvestAt,
      sellAt: plan.best.mandi,
      netRs: plan.best.netRs,
      spray: plan.best.spray,
      sprayFor: m.sprayFor,
      sprayTodayBlockedBecause: blockedToday,
      spraySlots: plan.spraySlots,
      irrigation: plan.irrigation,
      enumerated: plan.enumerated,
      illegalDropped: plan.illegalDropped,
      alternatives: plan.alternatives.slice(0, 6).map((a) => ({ harvestDay: a.harvestDay, mandi: a.mandi, netRs: a.netRs, lossFraction: a.lossFraction })),
      notes: plan.best.notes,
    },
    parsed,
    forwards: m.forwards.map((f) => f.text),
    assumptions: [
      `Spoilage ${Math.round(m.lot.spoilagePerDay * 100)}% of value per day of waiting (assumption, farmer can correct).`,
      `Rain-on-ripe-fruit loss ${Math.round(m.lot.rainCrackLoss * 100)}% (assumption).`,
      `"Rain expected" = hourly chance ≥ ${Math.round(PARAMS.weather.rainExpectedProb * 100)}% (conservative assumption).`,
      `Wind limit for spraying ${PARAMS.spray.maxWindKmh} km/h (see label-rules skill for the source).`,
      ...profile.mandis.filter((x) => x.transportAssumed).map((x) => `${x.name} transport assumed ₹${x.transportCost} (not given).`),
    ],
  };
}
