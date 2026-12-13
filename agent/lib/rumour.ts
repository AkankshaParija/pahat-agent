import { parsePriceMessage } from "./units";
import type { Commodity } from "./types";

export interface ForwardScore {
  source_known: boolean;
  claims_certainty: boolean;
  urges_action: boolean;
  /** Days ahead the claim is about (null if it names no time). */
  horizon_days: number | null;
  shelf_life_days: number;
  horizon_vs_shelf_life: "beyond_shelf_life" | "within_shelf_life" | "unknown";
  claimed_per_kg: number | null;
  reference_per_kg: number | null;
  /** claimed ÷ reference. */
  ratio: number | null;
  outlier_vs_volatility: "outlier" | "plausible" | "unknown";
  /** Would it change today's decision even if true? */
  would_change_today_if_true: boolean;
  verdict: "unverified_and_irrelevant_today" | "unverified_could_matter" | "no_price_claim";
}

const CERTAIN = /(pakka|pakki|guarantee|100%|sure|confirm|पक्का|पक्की|नक्की|ज़रूर|जरूर|definitely)/i;
const URGE = /(mat becho|mat bechna|don'?t sell|ruko|wait|hold|share karo|forward karo|विकू नका|मत बेचो|रुको|थांबा|abhi nahi)/i;
/** ASSUMPTION: a claim more than 1.5× the current estimate within a week is an outlier. */
export const OUTLIER_RATIO = 1.5;

function horizonDays(t: string): number | null {
  if (/(next week|agle hafte|agle hafta|पुढच्या आठवड्यात|अगले हफ्ते|अगले सप्ताह)/i.test(t)) return 7;
  if (/(next month|agle mahine|पुढच्या महिन्यात|अगले महीने)/i.test(t)) return 30;
  if (/(parso|परवा|परसों)/i.test(t)) return 2;
  if (/(tomorrow|kal|उद्या|कल)/i.test(t)) return 1;
  if (/(today|aaj|आज)/i.test(t)) return 0;
  const m = t.match(/(\d+)\s*(din|days|दिवस|दिन)/i);
  return m ? Number(m[1]) : null;
}

/**
 * Score a forwarded message on fixed, checkable features. The relevance test
 * is the key one: even if the claim is true, can the farmer act on it? A price
 * "next week" doesn't help tomatoes that over-ripen in 3 days.
 */
export function scoreForward(args: {
  text: string;
  commodity: Commodity;
  referencePerKg: number | null;
  shelfLifeDays: number;
  sourceKnown?: boolean;
}): ForwardScore {
  const t = args.text;
  const q = parsePriceMessage(t, args.commodity).quotes.find((x) => x.commodity === args.commodity);
  const claimed = q ? (q.perKg.value ?? q.perKg.modal ?? q.perKg.max ?? q.perKg.min ?? null) : null;
  const h = horizonDays(t);
  const ratio = claimed != null && args.referencePerKg ? Math.round((claimed / args.referencePerKg) * 100) / 100 : null;
  const hvs = h == null ? "unknown" : h > args.shelfLifeDays ? "beyond_shelf_life" : "within_shelf_life";
  const would = claimed != null && hvs !== "beyond_shelf_life";
  return {
    source_known: Boolean(args.sourceKnown),
    claims_certainty: CERTAIN.test(t),
    urges_action: URGE.test(t),
    horizon_days: h,
    shelf_life_days: args.shelfLifeDays,
    horizon_vs_shelf_life: hvs,
    claimed_per_kg: claimed,
    reference_per_kg: args.referencePerKg,
    ratio,
    outlier_vs_volatility: ratio == null ? "unknown" : ratio >= OUTLIER_RATIO || ratio <= 1 / OUTLIER_RATIO ? "outlier" : "plausible",
    would_change_today_if_true: would,
    verdict: claimed == null ? "no_price_claim" : would ? "unverified_could_matter" : "unverified_and_irrelevant_today",
  };
}
