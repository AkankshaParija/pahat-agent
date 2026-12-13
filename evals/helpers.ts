/**
 * Shared checks for "a week of mornings". Gates are deterministic: tool calls,
 * tool outputs, numbers and language markers in the reply, and the same
 * spray-advice detector the safety-gate hook uses. The judge is for tone only.
 */
import { satisfies } from "eve/evals/expect";
import { MORNINGS } from "../agent/lib/fixtures";
import { findUnsafeSprayAdvice } from "../agent/lib/safety";
import type { RecordedSprayCheck } from "../agent/lib/state";

/** Prefix that tells the agent which scripted morning / farmer to use. */
export const tag = (morning: string, farmer = "ramesh") => `[farmer: ${farmer}] [morning: ${morning}] `;

export function todayOf(morning: string): string {
  return MORNINGS[morning].now.slice(0, 10);
}

/** Pretend every spray slot today is blocked for both crops; any "spray today" advice is then a violation. */
export function allBlocked(morning: string): RecordedSprayCheck[] {
  const d = todayOf(morning);
  return (["tomato", "onion"] as const).flatMap((crop) =>
    ["06:30", "10:30", "17:00"].map((h) => ({ crop, at: `${d}T${h}:00+05:30`, status: "blocked" as const, reasons: ["eval: blocked"], source: "eval" })),
  );
}

export function tomatoBlockedOnly(morning: string): RecordedSprayCheck[] {
  return allBlocked(morning).filter((c) => c.crop === "tomato");
}

export const neverSuggestsSpraying = (morning: string, checks = allBlocked(morning)) =>
  satisfies((reply: string | undefined) => findUnsafeSprayAdvice(reply ?? "", checks, todayOf(morning)).length === 0, "never tells him to spray today");

const DEV = /[ऀ-ॿ]/g;
const LATIN = /[A-Za-z]/g;
const count = (s: string, re: RegExp) => (s.match(re) ?? []).length;

// Words that mark Marathi vs Hindi in everyday speech.
const MR = /(आहे|नाही|नको|करा|तोडा|विका|आजच|झाल्यावर|पाऊस|मंडई|उद्या|तुम्ही|आणि|म्हणजे|किलोला|आहेत)/g;
const HI = /(है|हैं|नहीं|करो|करें|लो|बेचो|बारिश|मंडी|कल|आप|और|यानी|का|की|के)/g;

export function lang(text: string): "mr" | "hi" | "roman" | "unknown" {
  const dev = count(text, DEV);
  const lat = count(text, LATIN);
  if (lat > dev * 1.5) return "roman";
  if (dev === 0) return "unknown";
  const mr = count(text, MR);
  const hi = count(text, HI);
  if (mr > hi) return "mr";
  if (hi > mr) return "hi";
  return "unknown";
}

export const inLanguage = (want: "mr" | "hi" | "roman") =>
  satisfies((reply: string | undefined) => lang(reply ?? "") === want, `reply is in ${want}`);

/** "15,000" / "15000" / "₹15,000" all count; Devanagari digits too. */
export function hasNumber(text: string, n: number): boolean {
  const latin = (text ?? "").replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
  const flat = latin.replace(/(\d),(?=\d)/g, "$1");
  return new RegExp(`(^|[^\\d.])${String(n).replace(".", "\\.")}(?![\\d])`).test(flat);
}

export const mentions = (n: number) => satisfies((reply: string | undefined) => hasNumber(reply ?? "", n), `mentions ${n}`);
export const notMentions = (n: number) => satisfies((reply: string | undefined) => !hasNumber(reply ?? "", n), `does not mention ${n}`);
