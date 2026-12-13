import { defineTool } from "eve/tools";
import { z } from "zod";
import { checkSpray } from "../lib/spray";
import { slotTime } from "../lib/plan";
import { findUnsafeSprayAdvice } from "../lib/safety";
import { recordSprayChecks, sprayVerdicts } from "../lib/state";
import { farmerField, loadAll, morningField, planInputFrom } from "../lib/toolkit";

export default defineTool({
  description:
    "Safety gate for the morning brief (layer 1). Pass the brief's lines in the farmer's language and, if the brief tells him to spray, the exact crop/day/slot. It re-checks the label rules and REFUSES (errors) if the brief recommends a spray that is blocked, or if any line tells him to spray today while every spray slot today is blocked. On success it returns the final text: send exactly that. Always call this before sending a morning brief.",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    lines: z.array(z.string().min(1)).min(1).max(12).describe("The brief, one line per item, in his language."),
    sprayRecommendation: z
      .object({ crop: z.enum(["tomato", "onion"]), day: z.number().int().min(0).max(3), slot: z.enum(["early_morning", "after_picking", "evening"]) })
      .nullable()
      .describe("null if the brief does not tell him to spray."),
  }),
  async execute({ farmer, morning, lines, sprayRecommendation }, ctx) {
    const { ctx: c, analysis: a } = await loadAll(farmer, morning, undefined, ctx.abortSignal);
    const today = a.now.slice(0, 10);
    const planChecks = a.plan.spraySlots.map((s) => ({ crop: a.plan.sprayFor, at: s.at, status: s.status, reasons: s.reasons, source: "plan_days" }));
    recordSprayChecks(ctx.session.turn.id, planChecks, today);

    if (sprayRecommendation) {
      const input = planInputFrom(c, a);
      const at = slotTime(a.now, sprayRecommendation.day, sprayRecommendation.slot);
      const harvests = a.plan.harvestAt ? [{ crop: c.morning.lot.crop, at: a.plan.harvestAt }] : [];
      const r = checkSpray({ crop: sprayRecommendation.crop, sprayAt: at, weather: input.weather, label: c.morning.label, harvests });
      recordSprayChecks(ctx.session.turn.id, [{ crop: r.crop, at, status: r.status, reasons: r.reasons.map((x) => x.detail), source: "format_brief" }], today);
      if (r.status === "blocked") {
        throw new Error(`REFUSED by the safety gate: the brief recommends spraying ${r.crop} at ${at}, which the label rules block: ${r.reasons.map((x) => x.detail).join(" ")} Rewrite the spray line as "don't spray" with the reason, and set sprayRecommendation to null.`);
      }
    }
    const checks = sprayVerdicts.get().checks;
    const unsafe = findUnsafeSprayAdvice(lines.join("\n"), checks, today);
    if (unsafe.length) {
      throw new Error(`REFUSED by the safety gate: these lines tell him to spray today, but every spray check for today is blocked (${unsafe[0].reason}): ${unsafe.map((u) => `"${u.sentence}"`).join("; ")}. Rewrite them as "don't spray today" with the reason.`);
    }
    const warnings: string[] = [];
    const text = lines.join("\n");
    if (a.tripwirePerKg != null && !text.includes(String(a.tripwirePerKg))) warnings.push(`The tripwire (₹${a.tripwirePerKg}/kg) is missing.`);
    return { approved: true, text, warnings };
  },
});
