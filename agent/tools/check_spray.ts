import { defineTool } from "eve/tools";
import { z } from "zod";
import { checkSpray } from "../lib/spray";
import { slotTime } from "../lib/plan";
import { recordSprayChecks } from "../lib/state";
import { atLocal, toIstIso, toMs } from "../lib/time";
import { PARAMS } from "../lib/params";
import { farmerField, loadAll, morningField, planInputFrom } from "../lib/toolkit";

export default defineTool({
  description:
    "HARD label rules for one spray: rain expected within the label's hours, wind too strong (drift), harvest of the SAME crop within the label's days, no weather data. Returns allowed or blocked with reasons. If it says blocked you must never suggest spraying at that time. The harvest rule is per crop: spraying onions does not block the tomato harvest.",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    crop: z.enum(["tomato", "onion"]).describe("The crop being sprayed. Ask the farmer if unknown."),
    day: z.number().int().min(0).max(3).default(0).describe("0 = today, 1 = tomorrow, ..."),
    slot: z.enum(["early_morning", "after_picking", "evening"]).default("early_morning"),
    harvestDays: z
      .array(z.object({ crop: z.enum(["tomato", "onion"]), day: z.number().int().min(0).max(10) }))
      .optional()
      .describe("Planned pickings. Omit to use the plan's own harvest (e.g. tomatoes picked today) and any already planned."),
  }),
  async execute({ farmer, morning, crop, day, slot, harvestDays }, ctx) {
    const { ctx: c, analysis } = await loadAll(farmer, morning, undefined, ctx.abortSignal);
    const input = planInputFrom(c, analysis);
    const nowMs = toMs(c.morning.now);
    const at = (d: number) => toIstIso(atLocal(nowMs, d, PARAMS.harvest.startLocalHour));
    const harvests = harvestDays
      ? harvestDays.map((h) => ({ crop: h.crop, at: at(h.day) }))
      : [
          ...(input.otherHarvests ?? []).map((h) => ({ crop: h.crop, at: at(h.day) })),
          ...(analysis.plan.harvestDay != null ? [{ crop: c.morning.lot.crop, at: at(analysis.plan.harvestDay) }] : []),
        ];
    const sprayAt = slotTime(c.morning.now, day, slot);
    const r = checkSpray({ crop, sprayAt, weather: input.weather, label: c.morning.label, harvests });
    recordSprayChecks(ctx.session.turn.id, [{ crop, at: sprayAt, status: r.status, reasons: r.reasons.map((x) => x.detail), source: "check_spray" }], c.morning.now.slice(0, 10));
    return { ...r, harvestsConsidered: harvests, label: c.morning.label.text ?? c.morning.label, notes: c.notes };
  },
});
