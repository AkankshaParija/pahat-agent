import type { Mandi } from "./types";
import { roundRupees } from "./units";

export interface MandiOption {
  mandi: string;
  pricePerKg: number;
  transportCost: number;
  transportAssumed: boolean;
  gross: number;
  net: number;
  /** Price this mandi needs to match the best option, ₹/kg. null for the best one. */
  breakEvenPerKg: number | null;
  priceNote?: string;
}

export interface MandiComparison {
  kg: number;
  options: MandiOption[];
  best: string;
  /** Rupees the best option beats the runner-up by. */
  marginRs: number;
}

/**
 * Net rupees per mandi after transport, for the whole lot, plus the price
 * each other mandi would need to match the best one:
 *   breakEven_m = (bestNet + transport_m) / kg
 * e.g. Nandgaon needs (15,000 + 1,500) / 1,200 = ₹13.75/kg to match Sahyadri.
 */
export function compareMandis(
  kg: number,
  options: { mandi: Mandi; pricePerKg: number; priceNote?: string }[],
): MandiComparison {
  if (kg <= 0) throw new Error("kg must be > 0");
  if (!options.length) throw new Error("no mandis to compare");
  const rows: MandiOption[] = options.map((o) => {
    const gross = kg * o.pricePerKg;
    return {
      mandi: o.mandi.name,
      pricePerKg: o.pricePerKg,
      transportCost: o.mandi.transportCost,
      transportAssumed: Boolean(o.mandi.transportAssumed),
      gross: roundRupees(gross),
      net: roundRupees(gross - o.mandi.transportCost),
      breakEvenPerKg: null,
      priceNote: o.priceNote,
    };
  });
  rows.sort((a, b) => b.net - a.net);
  const best = rows[0];
  for (const r of rows.slice(1)) {
    r.breakEvenPerKg = Math.round(((best.net + r.transportCost) / kg) * 100) / 100;
  }
  return {
    kg,
    options: rows,
    best: best.mandi,
    marginRs: rows.length > 1 ? best.net - rows[1].net : 0,
  };
}

/**
 * Waiting pays only if the later price beats today's price ÷ (1 − loss):
 * the crop is a battery that leaks.
 */
export function waitBreakEven(todayPerKg: number, lossFraction: number): number {
  if (lossFraction < 0 || lossFraction >= 1) throw new Error("lossFraction must be in [0, 1)");
  return Math.round((todayPerKg / (1 - lossFraction)) * 100) / 100;
}

export interface BidCheck {
  decision: "sell_all" | "sell_half";
  bidPerKg: number;
  tripwirePerKg: number;
  sellNowKg: number;
  carryBackKg: number;
  rsNow: number;
  /** For sell_half: price the carried-back half needs in `holdDays` to beat selling it now. */
  carryBackBreakEvenPerKg: number | null;
  holdDays: number;
  reason: string;
}

/**
 * The mandi gate: standing at the mandi with a bid in hand. At or above the
 * tripwire, sell everything. Below it, the morning's data no longer describes
 * the market: sell half (locks in cash) and carry half back, if the crop can
 * wait `holdDays`. If it can't wait, sell all anyway.
 */
export function checkBid(args: {
  bidPerKg: number;
  tripwirePerKg: number;
  kg: number;
  ripeDaysLeft: number;
  spoilagePerDay: number;
  holdDays?: number;
}): BidCheck {
  const holdDays = args.holdDays ?? 2;
  const canWait = args.ripeDaysLeft > holdDays;
  if (args.bidPerKg >= args.tripwirePerKg || !canWait) {
    return {
      decision: "sell_all",
      bidPerKg: args.bidPerKg,
      tripwirePerKg: args.tripwirePerKg,
      sellNowKg: args.kg,
      carryBackKg: 0,
      rsNow: roundRupees(args.kg * args.bidPerKg),
      carryBackBreakEvenPerKg: null,
      holdDays,
      reason:
        args.bidPerKg >= args.tripwirePerKg
          ? `Bid ₹${args.bidPerKg}/kg is at or above your limit of ₹${args.tripwirePerKg}/kg.`
          : `Bid is below your limit, but the crop can't wait ${holdDays} days (over-ripens in ${args.ripeDaysLeft}).`,
    };
  }
  const half = args.kg / 2;
  const loss = Math.min(0.99, args.spoilagePerDay * holdDays);
  return {
    decision: "sell_half",
    bidPerKg: args.bidPerKg,
    tripwirePerKg: args.tripwirePerKg,
    sellNowKg: half,
    carryBackKg: half,
    rsNow: roundRupees(half * args.bidPerKg),
    carryBackBreakEvenPerKg: waitBreakEven(args.bidPerKg, loss),
    holdDays,
    reason: `Bid ₹${args.bidPerKg}/kg is below your limit of ₹${args.tripwirePerKg}/kg: the market has moved since the data. Sell half, keep half for ${holdDays} days.`,
  };
}

export interface OutcomeLog {
  predictedPerKg: number;
  actualPerKg: number;
  errorPerKg: number;
  direction: "high" | "low" | "right";
  sentence: string;
}

/** Compare what we predicted with what he got. Admits misses plainly. */
export function logOutcome(predictedPerKg: number, actualPerKg: number): OutcomeLog {
  const err = Math.round((predictedPerKg - actualPerKg) * 100) / 100;
  const direction = Math.abs(err) < 0.25 ? "right" : err > 0 ? "high" : "low";
  const sentence =
    direction === "right"
      ? `I said ₹${predictedPerKg}, you got ₹${actualPerKg}. That was right.`
      : `I said ₹${predictedPerKg}, you got ₹${actualPerKg}. I was ₹${Math.abs(err)} too ${direction}.`;
  return { predictedPerKg, actualPerKg, errorPerKg: err, direction, sentence };
}
