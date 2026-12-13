import { defineTool } from "eve/tools";
import { z } from "zod";
import { compareMandis, waitBreakEven } from "../lib/mandis";
import { farmerField, loadAll, morningField, overridesField } from "../lib/toolkit";

export default defineTool({
  description:
    "Rupees he keeps at each mandi after transport for the whole lot, the price each other mandi would need to match the best one (break-even), and the price waiting N days needs to beat (today's price ÷ (1 − spoilage)). Use pricePerKg overrides only for a rate the farmer states.",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    overrides: overridesField,
    pricePerKg: z.record(z.string(), z.number().positive()).optional().describe('Override a mandi price, e.g. {"Nandgaon": 14} if the farmer reports it.'),
    waitDays: z.number().int().min(1).max(7).default(2),
  }),
  async execute({ farmer, morning, overrides, pricePerKg, waitDays }, ctx) {
    const { ctx: c, analysis } = await loadAll(farmer, morning, overrides, ctx.abortSignal);
    const opts = c.profile.mandis
      .map((md) => ({ mandi: md, pricePerKg: pricePerKg?.[md.name] ?? analysis.prices[md.name].displayPerKg, priceNote: pricePerKg?.[md.name] ? "farmer's figure" : analysis.prices[md.name].freshestAgeWords ?? undefined }))
      .filter((o): o is { mandi: typeof o.mandi; pricePerKg: number; priceNote: string | undefined } => o.pricePerKg != null);
    if (!opts.length) return { error: "No usable price for any mandi.", notes: c.notes };
    const cmp = compareMandis(c.morning.lot.kg, opts);
    const loss = Math.min(0.9, c.morning.lot.spoilagePerDay * waitDays);
    const best = cmp.options[0];
    return {
      ...cmp,
      wait: { days: waitDays, assumedLossFraction: loss, kgAfterLoss: Math.round(c.morning.lot.kg * (1 - loss)), breakEvenPerKg: waitBreakEven(best.pricePerKg, loss), lossIsAssumption: true },
      priceAge: analysis.priceAgeWords,
      notes: [...c.notes, ...analysis.assumptions.filter((a) => /transport|Spoilage/.test(a))],
    };
  },
});
