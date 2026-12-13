import { PARAMS } from "./params";
import { ageWords, hoursBetween, toMs } from "./time";
import type { Commodity, PriceSource, SourceKind } from "./types";
import { toPerKg, roundToStep } from "./units";

export interface FusedContribution {
  id: string;
  kind: SourceKind;
  ageHours: number;
  ageWords: string;
  /** Point value in ₹/kg after bias correction. */
  pointPerKg: number;
  rawPointPerKg: number;
  weight: number;
  /** Share of the final estimate, 0..1. */
  share: number;
}

export interface FusedPrice {
  commodity: Commodity;
  mandi: string;
  /** null when no usable source. */
  estimatePerKg: number | null;
  /** Rounded to ₹0.5: the number the farmer sees and the one used for rupees. */
  displayPerKg: number | null;
  band: { lowPerKg: number; highPerKg: number } | null;
  /** Bid below this → something has changed since the data: sell half. */
  tripwirePerKg: number | null;
  freshestAgeHours: number | null;
  freshestAgeWords: string | null;
  stale: boolean;
  contributions: FusedContribution[];
  excluded: { id: string; reason: string }[];
}

function pointOf(s: PriceSource): number | null {
  if (s.modal != null) return toPerKg(s.modal, s.unit);
  if (s.min != null && s.max != null) return toPerKg((s.min + s.max) / 2, s.unit);
  if (s.min != null) return toPerKg(s.min, s.unit);
  if (s.max != null) return toPerKg(s.max, s.unit);
  return null;
}

/**
 * Fuse price sources for one commodity at one mandi, like fusing noisy
 * sensors: each source has a reliability, a bias, and a weight that halves
 * every `halfLifeHours`. Forwards get zero weight. Other commodities and other
 * mandis are excluded (with the reason recorded) so "onion ₹1,800" can never
 * leak into the tomato price.
 */
export function fusePrices(
  sources: PriceSource[],
  opts: { commodity: Commodity; mandi: string; now: string },
): FusedPrice {
  const P = PARAMS.prices;
  const nowMs = toMs(opts.now);
  const excluded: FusedPrice["excluded"] = [];
  const contributions: FusedContribution[] = [];

  for (const s of sources) {
    if (s.commodity !== opts.commodity) {
      excluded.push({ id: s.id, reason: `different commodity (${s.commodity})` });
      continue;
    }
    if (s.mandi.toLowerCase() !== opts.mandi.toLowerCase()) {
      excluded.push({ id: s.id, reason: `different mandi (${s.mandi})` });
      continue;
    }
    const cfg = P.sources[s.kind];
    if (!cfg || cfg.reliability <= 0) {
      excluded.push({ id: s.id, reason: s.kind === "forward" ? "forward: unverified, sent to rumour checker" : "zero reliability" });
      continue;
    }
    const raw = pointOf(s);
    if (raw == null) {
      excluded.push({ id: s.id, reason: "no price in source" });
      continue;
    }
    const ageHours = Math.max(0, hoursBetween(s.observedAt, opts.now));
    const decay = Math.pow(0.5, ageHours / P.halfLifeHours);
    contributions.push({
      id: s.id,
      kind: s.kind,
      ageHours,
      ageWords: ageWords(ageHours, toMs(s.observedAt), nowMs),
      rawPointPerKg: raw,
      pointPerKg: raw * cfg.biasFactor,
      weight: cfg.reliability * decay,
      share: 0,
    });
  }

  if (!contributions.length) {
    return {
      commodity: opts.commodity,
      mandi: opts.mandi,
      estimatePerKg: null,
      displayPerKg: null,
      band: null,
      tripwirePerKg: null,
      freshestAgeHours: null,
      freshestAgeWords: null,
      stale: true,
      contributions,
      excluded,
    };
  }

  const wSum = contributions.reduce((a, c) => a + c.weight, 0);
  for (const c of contributions) c.share = c.weight / wSum;
  const est = contributions.reduce((a, c) => a + c.share * c.pointPerKg, 0);
  const variance = contributions.reduce((a, c) => a + c.share * (c.pointPerKg - est) ** 2, 0);
  const freshest = contributions.reduce((a, c) => (c.ageHours < a.ageHours ? c : a));
  // Older data → wider band: widen by the freshest source's age in days.
  const halfWidth = Math.max(P.minBandHalfWidthPerKg, Math.sqrt(variance)) * (1 + freshest.ageHours / 24);
  const low = est - halfWidth;
  const high = est + halfWidth;

  return {
    commodity: opts.commodity,
    mandi: opts.mandi,
    estimatePerKg: est,
    displayPerKg: roundToStep(est),
    band: { lowPerKg: roundToStep(low), highPerKg: roundToStep(high) },
    // Below the bottom of the band, the morning's data no longer describes the market.
    tripwirePerKg: Math.max(0, Math.floor(low)),
    freshestAgeHours: freshest.ageHours,
    freshestAgeWords: freshest.ageWords,
    stale: freshest.ageHours > P.staleAfterHours,
    contributions,
    excluded,
  };
}
