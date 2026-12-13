/** Shared pieces for the thin tool wrappers in agent/tools/. */
import { z } from "zod";
import { loadMorning, type Overrides } from "./context";
import { analyzeMorning } from "./morning";
import { fuseWeather } from "./weather";
import type { PlanInput } from "./plan";

export const farmerField = z
  .string()
  .optional()
  .describe('Farmer profile id: "ramesh" (default) or "sunita".');
export const morningField = z
  .string()
  .optional()
  .describe('Which morning\'s data: a scripted morning id such as "day1" (the problem\'s data), or "live" for today\'s real weather. Omit for the default. If the user message has a [morning: X] tag, pass X.');
export const overridesField = z
  .object({
    spoilagePerDay: z.number().min(0).max(0.9).optional().describe("Farmer's correction, fraction per day, e.g. 0.025 if he says 5% will spoil over 2 days."),
    kg: z.number().positive().optional().describe("Farmer's correction to the lot size in kg (12 quintal = 1200 kg)."),
    sprayFor: z.enum(["tomato", "onion"]).nullable().optional().describe("Which crop the spray is for, if the farmer said."),
    ripeDaysLeft: z.number().min(0).max(30).optional(),
  })
  .optional()
  .describe("Corrections the farmer gave in this conversation. Re-run with these when he pushes back.");

export async function loadAll(farmer?: string, morning?: string, overrides?: Overrides, signal?: AbortSignal) {
  const ctx = await loadMorning(farmer ?? "ramesh", morning, overrides ?? {}, { signal });
  const analysis = analyzeMorning(ctx.morning, ctx.profile, ctx.live);
  return { ctx, analysis };
}

export function planInputFrom(ctx: Awaited<ReturnType<typeof loadMorning>>, analysis: ReturnType<typeof analyzeMorning>): PlanInput {
  const m = ctx.morning;
  const hasAny = Boolean(m.weather.app || m.weather.radio || ctx.live || m.weather.live);
  return {
    now: m.now,
    weather: hasAny ? fuseWeather({ ...m.weather, live: ctx.live ?? m.weather.live ?? null }, m.now) : null,
    label: m.label,
    lot: m.lot,
    sprayFor: m.sprayFor,
    mandis: ctx.profile.mandis.map((md) => ({ mandi: md, pricePerKg: analysis.prices[md.name].displayPerKg })),
    otherHarvests: m.plannedHarvests,
    soilDryTop: m.soil.dryTop,
  };
}
