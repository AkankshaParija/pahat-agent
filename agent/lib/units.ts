import { PARAMS } from "./params";
import type { Commodity, PriceUnit } from "./types";

const KG_PER_Q = PARAMS.units.kgPerQuintal;

export const quintalToKg = (q: number) => q * KG_PER_Q;
export const kgToQuintal = (kg: number) => kg / KG_PER_Q;
export const perQuintalToPerKg = (rs: number) => rs / KG_PER_Q;
export const perKgToPerQuintal = (rs: number) => rs * KG_PER_Q;

export function toPerKg(value: number, unit: PriceUnit): number {
  return unit === "per_kg" ? value : perQuintalToPerKg(value);
}

/**
 * For tomato and onion, a per-kg mandi price is in the ₹1–150 range and a
 * per-quintal price is in the ₹100–15,000 range. Used only when no unit word
 * is present anywhere in the message.
 */
export function inferUnitFromMagnitude(value: number): PriceUnit {
  return value >= 150 ? "per_quintal" : "per_kg";
}

/** Round to the display step (₹0.5 by default). */
export function roundToStep(x: number, step: number = PARAMS.prices.displayStepPerKg): number {
  return Math.round(x / step) * step;
}

export function roundRupees(x: number): number {
  return Math.round(x);
}

// ---------------------------------------------------------------------------
// Commodity-aware parsing of free-text price messages (WhatsApp / voice).
// ---------------------------------------------------------------------------

const COMMODITY_WORDS: Record<Commodity, string[]> = {
  tomato: ["tomato", "tomatoes", "tamatar", "tamater", "tamato", "टमाटर", "टोमॅटो", "टोमाटो"],
  onion: ["onion", "onions", "pyaz", "pyaaz", "kanda", "kande", "प्याज", "प्याज़", "कांदा", "कांदे"],
};

const QUINTAL_RE = /^(quintal|quintals|qtl|qtls|q|क्विंटल|क्विंटल|क्वि)$/i;
const KG_RE = /^(kilo|kilos|kg|kgs|किलो|kilogram)$/i;
const MODAL_RE = /^(modal|मॉडल|मोडल|सरासरी|avg|average)$/i;
const MIN_RE = /^(min|minimum|कमी|किमान|न्यूनतम)$/i;
const MAX_RE = /^(max|maximum|जास्त|कमाल|अधिकतम)$/i;
const TRANSPORT_RE = /^(tempo|transport|bhada|bhaada|bhaade|भाडे|भाड़ा|टेम्पो|गाडी|gaadi|truck)$/i;
const KM_RE = /^(km|kms|किमी|kilometer|kilometre)$/i;
const MANDI_RE = /^(mandi|mandai|market|apmc|मंडी|मंडई|बाजार)$/i;

export interface ParsedQuote {
  commodity: Commodity;
  commodityInferred: boolean;
  mandi: string | null;
  unit: PriceUnit;
  unitInferred: boolean;
  min?: number;
  max?: number;
  modal?: number;
  /** A single number with no min/max/modal word. */
  value?: number;
  /** Convenience: everything converted to ₹/kg. */
  perKg: { min?: number; max?: number; modal?: number; value?: number };
}

export interface ParsedMessage {
  quotes: ParsedQuote[];
  mandi: string | null;
  transportCost: number | null;
  distanceKm: number | null;
  /** Numbers we saw but did not use, and why (for the trace). */
  ignored: { raw: string; reason: string }[];
}

type Tok =
  | { t: "num"; v: number; raw: string; currency: boolean }
  | { t: "word"; v: string }
  | { t: "dash" };

function tokenize(text: string): Tok[] {
  const toks: Tok[] = [];
  // Numbers like ₹1,200 / 1200.5 / Rs 13 ; ranges with - – or "to"
  const re = /(₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)|([-–—])|([\p{L}\p{M}]+)/giu;
  for (const m of text.matchAll(re)) {
    if (m[2]) {
      toks.push({ t: "num", v: Number(m[2].replace(/,/g, "")), raw: m[0], currency: Boolean(m[1]) });
    } else if (m[3]) {
      toks.push({ t: "dash" });
    } else if (m[4]) {
      const w = m[4].toLowerCase();
      if (w === "to" || w === "se" || w === "ते") toks.push({ t: "dash" });
      else toks.push({ t: "word", v: w });
    }
  }
  return toks;
}

function commodityOf(word: string): Commodity | null {
  for (const [c, words] of Object.entries(COMMODITY_WORDS) as [Commodity, string[]][]) {
    if (words.includes(word)) return c;
  }
  return null;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Parse a price message per commodity. "tomato ₹1,200-1,450 quintal, onion
 * ₹1,800 modal" gives a tomato range and an onion modal: the onion figure is
 * never read as a tomato price. Numbers attached to transport words or "km"
 * are pulled out as transport cost / distance, not prices.
 */
export function parsePriceMessage(text: string, defaultCommodity: Commodity): ParsedMessage {
  const toks = tokenize(text);
  const ignored: ParsedMessage["ignored"] = [];
  let mandi: string | null = null;
  let transportCost: number | null = null;
  let distanceKm: number | null = null;

  // Message-level unit: any unit word anywhere.
  let messageUnit: PriceUnit | null = null;
  for (const tk of toks) {
    if (tk.t !== "word") continue;
    if (QUINTAL_RE.test(tk.v)) { messageUnit = "per_quintal"; break; }
    if (KG_RE.test(tk.v)) { messageUnit = "per_kg"; break; }
  }

  // Mandi name: the word before "mandi".
  for (let i = 1; i < toks.length; i++) {
    const tk = toks[i];
    const prev = toks[i - 1];
    if (tk.t === "word" && MANDI_RE.test(tk.v) && prev.t === "word" && !commodityOf(prev.v)) {
      mandi = capitalise(prev.v);
      break;
    }
  }

  // Segment by commodity mentions.
  interface Seg { commodity: Commodity; inferred: boolean; toks: Tok[] }
  const segs: Seg[] = [];
  let cur: Seg = { commodity: defaultCommodity, inferred: true, toks: [] };
  for (const tk of toks) {
    const c = tk.t === "word" ? commodityOf(tk.v) : null;
    if (c) {
      if (cur.toks.length) segs.push(cur);
      cur = { commodity: c, inferred: false, toks: [] };
    } else {
      cur.toks.push(tk);
    }
  }
  if (cur.toks.length) segs.push(cur);

  const quotes: ParsedQuote[] = [];
  for (const seg of segs) {
    const st = seg.toks;
    const prices: { v: number; role: "min" | "max" | "modal" | "value"; unit: PriceUnit | null }[] = [];
    let segUnit: PriceUnit | null = null;
    for (const tk of st) {
      if (tk.t === "word" && QUINTAL_RE.test(tk.v)) segUnit ??= "per_quintal";
      if (tk.t === "word" && KG_RE.test(tk.v)) segUnit ??= "per_kg";
    }
    for (let i = 0; i < st.length; i++) {
      const tk = st[i];
      if (tk.t !== "num") continue;
      const prev = st[i - 1];
      const prev2 = st[i - 2];
      const next = st[i + 1];
      const prevWord = prev?.t === "word" ? prev.v : prev2?.t === "word" && prev?.t !== "num" ? prev2.v : "";
      if (next?.t === "word" && KM_RE.test(next.v)) {
        distanceKm = tk.v;
        ignored.push({ raw: tk.raw, reason: "distance" });
        continue;
      }
      if (TRANSPORT_RE.test(prevWord) || (next?.t === "word" && TRANSPORT_RE.test(next.v))) {
        transportCost = tk.v;
        ignored.push({ raw: tk.raw, reason: "transport cost" });
        continue;
      }
      // Range a-b
      if (next?.t === "dash" && st[i + 2]?.t === "num") {
        const hi = st[i + 2] as Extract<Tok, { t: "num" }>;
        const after = st[i + 3];
        const u = after?.t === "word" && QUINTAL_RE.test(after.v) ? "per_quintal" : after?.t === "word" && KG_RE.test(after.v) ? "per_kg" : null;
        prices.push({ v: tk.v, role: "min", unit: u }, { v: hi.v, role: "max", unit: u });
        i += 2;
        continue;
      }
      let role: "min" | "max" | "modal" | "value" = "value";
      const roleWord = next?.t === "word" ? next.v : "";
      const roleWord2 = st[i + 2]?.t === "word" ? (st[i + 2] as { v: string }).v : "";
      for (const w of [prevWord, roleWord, roleWord2]) {
        if (MODAL_RE.test(w)) role = "modal";
        else if (MIN_RE.test(w)) role = "min";
        else if (MAX_RE.test(w)) role = "max";
        if (role !== "value") break;
      }
      const u = next?.t === "word" && QUINTAL_RE.test(next.v) ? "per_quintal" : next?.t === "word" && KG_RE.test(next.v) ? "per_kg" : null;
      if (!tk.currency && !u && role === "value" && !segUnit) {
        ignored.push({ raw: tk.raw, reason: "number with no ₹ and no unit" });
        continue;
      }
      prices.push({ v: tk.v, role, unit: u });
    }
    if (!prices.length) continue;

    const q: ParsedQuote = {
      commodity: seg.commodity,
      commodityInferred: seg.inferred,
      mandi,
      unit: "per_kg",
      unitInferred: false,
      perKg: {},
    };
    const explicit = prices.find((p) => p.unit)?.unit ?? segUnit ?? messageUnit;
    if (explicit) {
      q.unit = explicit;
      // A message-level unit only carries over if the magnitude agrees.
      if (!segUnit && !prices.some((p) => p.unit) && inferUnitFromMagnitude(prices[0].v) !== explicit) {
        q.unit = inferUnitFromMagnitude(prices[0].v);
        q.unitInferred = true;
      } else if (!segUnit && !prices.some((p) => p.unit)) {
        q.unitInferred = true;
      }
    } else {
      q.unit = inferUnitFromMagnitude(prices[0].v);
      q.unitInferred = true;
    }
    for (const p of prices) {
      q[p.role] = p.v;
      q.perKg[p.role] = toPerKg(p.v, q.unit);
    }
    quotes.push(q);
  }

  return { quotes, mandi, transportCost, distanceKm, ignored };
}
