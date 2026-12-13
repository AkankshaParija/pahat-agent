import { defineTool } from "eve/tools";
import { z } from "zod";
import { loadMorning } from "../lib/context";
import { sourcesFromMessages } from "../lib/morning";
import { fusePrices } from "../lib/prices";
import type { PriceSource } from "../lib/types";
import { parsePriceMessage } from "../lib/units";
import { farmerField, morningField } from "../lib/toolkit";

export default defineTool({
  description:
    "Fuse all price reports for one crop at each mandi into one estimate (₹/kg) with a band, like noisy sensors: older reports count less, traders' figures are shaded down, forwards count zero, other crops are excluded. Returns displayPerKg (the number to tell him), the band, the age in words, stale flag and the tripwire (if the bid is below it, sell half). Pass extraMessages for rates the farmer pastes or says.",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    commodity: z.enum(["tomato", "onion"]).optional(),
    extraMessages: z
      .array(z.object({ text: z.string(), from: z.enum(["trader", "neighbour", "portal", "farmer"]), hoursAgo: z.number().min(0).optional() }))
      .optional()
      .describe("Rates the farmer just gave, as text."),
  }),
  async execute({ farmer, morning, commodity, extraMessages }, ctx) {
    const c = await loadMorning(farmer ?? "ramesh", morning, {}, { signal: ctx.abortSignal });
    const m = c.morning;
    const crop = commodity ?? m.lot.crop;
    const sources: PriceSource[] = [...m.prices, ...sourcesFromMessages(m)];
    const nowMs = Date.parse(m.now);
    const unparsed: string[] = [];
    (extraMessages ?? []).forEach((x, i) => {
      const p = parsePriceMessage(x.text, crop);
      p.quotes.forEach((q, j) => {
        const mandi = q.mandi ?? c.profile.homeMandi;
        sources.push({
          id: `extra-${i}-${j}`, kind: x.from, mandi, commodity: q.commodity, unit: q.unit,
          min: q.min, max: q.max, modal: q.modal ?? q.value,
          observedAt: new Date(nowMs - (x.hoursAgo ?? 0) * 3600_000).toISOString(), text: x.text,
        });
      });
      if (!p.quotes.length) unparsed.push(x.text);
    });
    const byMandi = Object.fromEntries(
      c.profile.mandis.map((md) => {
        const f = fusePrices(sources, { commodity: crop, mandi: md.name, now: m.now });
        return [md.name, {
          displayPerKg: f.displayPerKg,
          band: f.band,
          tripwirePerKg: f.tripwirePerKg,
          age: f.freshestAgeWords,
          stale: f.stale,
          used: f.contributions.map((x) => ({ from: x.kind, perKg: Math.round(x.pointPerKg * 100) / 100, age: x.ageWords, weightShare: Math.round(x.share * 100) / 100 })),
          excluded: f.excluded,
        }];
      }),
    );
    return { commodity: crop, now: m.now, mandis: byMandi, unparsed, notes: c.notes };
  },
});
