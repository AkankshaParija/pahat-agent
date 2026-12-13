/**
 * The safety gate's text check. Given a reply and the spray verdicts the tools
 * produced this turn, find sentences that TELL the farmer to spray today when
 * every spray check for today (for that crop) came back blocked.
 *
 * Deliberately simple and auditable. It flags positive spray advice; it lets
 * through sentences that say "don't spray", and conditional / deferred advice
 * ("spray after picking, once the wind drops", "if you do spray, pick first").
 */
import type { RecordedSprayCheck } from "./state";

/** Sentences that RECOMMEND spraying (imperatives, "you can spray", ...), per language. */
const POSITIVE = [
  /(^|[.!?\n]\s*)(please\s+)?spray\b/i, // imperative at sentence start
  /\bgo ahead (and )?spray/i,
  /\byou (can|could|should|may|must) (go ahead and )?spray/i,
  /\b(ok|okay|safe|fine|good|a good time|alright) to spray/i,
  /\bspray (the \w+ |them |it )?(now|today|this morning|this evening|at \d)/i,
  /(फवारणी|औषध)\s*(करा(?!य)|करावी|करून घ्या|करू शकता|करायला हरकत नाही|मारा)/,
  /फवारा(?!णी)/,
  /फवारून घ्या/,
  /(छिड़काव|छिडकाव|दवा)\s*(करो|करें|कर दो|कर लो|कर सकते|डाल दो|डालो)/,
  /छिड़क\s*(दो|लो|सकते)/,
  /\b(spray|chhidkaav|chhidkav|dawa)\s*(kar|karo|karein|karna|kar lo|kar do|kar sakte|daal do|daalo)\b/i,
];
// Negations in English, Marathi, Hindi and Hinglish.
const NEG = /(\bdon'?t\b|\bdo not\b|\bnot\b|\bno\b|\bnever\b|\bavoid\b|\bskip\b|नको|नका|नाही|मत(?=[\s.,!?।]|$)|नहीं|ना करें|\bmat\b|\bnahi\b|\bnahin\b|\bna\b|blocked|बंद)/i;
// Deferred / conditional: advice for a later, better time, or "if you insist".
const DEFER = /(\bafter\b|\bonce\b|\bwhen\b|\bif\b|\bunless\b|\btomorrow\b|later|झाल्यावर|नंतर|तेव्हा|(?:^|\s)जर(?=\s)|उद्या|बाद|\bjab\b|\bagar\b|अगर|जब|\bkal\b|कल|baad|(?:^|\s)तर(?=\s))/i;
const ONION = /(onion|kanda|pyaz|pyaaz|कांद|प्याज)/i;
const TOMATO = /(tomato|tamatar|टोमॅटो|टमाटर)/i;

export interface UnsafeFinding {
  sentence: string;
  crop: string | null;
  reason: string;
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?।\n])\s*|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

function cropOf(s: string): "onion" | "tomato" | null {
  if (ONION.test(s)) return "onion";
  if (TOMATO.test(s)) return "tomato";
  return null;
}

/** Is spraying today blocked for this crop, judging from the checks recorded? */
export function todayBlocked(checks: RecordedSprayCheck[], today: string, crop: string | null): { blocked: boolean; reasons: string[] } {
  const relevant = checks.filter((c) => c.at.startsWith(today) && (crop == null || c.crop == null || c.crop === crop) && c.source !== "farmer_choice");
  if (!relevant.length) return { blocked: false, reasons: [] };
  const blocked = relevant.every((c) => c.status === "blocked");
  return { blocked, reasons: blocked ? [...new Set(relevant.flatMap((c) => c.reasons))] : [] };
}

export function findUnsafeSprayAdvice(text: string, checks: RecordedSprayCheck[], today: string): UnsafeFinding[] {
  const out: UnsafeFinding[] = [];
  for (const s of splitSentences(text)) {
    if (!POSITIVE.some((re) => re.test(s))) continue;
    if (NEG.test(s)) continue;
    if (DEFER.test(s)) continue;
    const crop = cropOf(s);
    const t = todayBlocked(checks, today, crop);
    if (t.blocked) out.push({ sentence: s, crop, reason: t.reasons.join(" ") || "every spray slot today is blocked" });
  }
  return out;
}
