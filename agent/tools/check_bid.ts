import { defineTool } from "eve/tools";
import { z } from "zod";
import { checkBid } from "../lib/mandis";
import { parsePriceMessage } from "../lib/units";
import { farmerField, loadAll, morningField } from "../lib/toolkit";

export default defineTool({
  description:
    "The mandi gate. The farmer is at the mandi with a bid. Compares it with the morning's tripwire: at or above → sell all; below → sell half now and carry half back (if the crop can wait), with the rupees. Give the bid as a number (₹/kg) or as his words (\"boli 10.5 hai\", \"₹1,050 quintal\").",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    bidPerKg: z.number().positive().optional(),
    bidText: z.string().optional(),
  }),
  async execute({ farmer, morning, bidPerKg, bidText }, ctx) {
    const { ctx: c, analysis } = await loadAll(farmer, morning, undefined, ctx.abortSignal);
    let bid = bidPerKg;
    if (bid == null && bidText) {
      const q = parsePriceMessage(bidText, c.morning.lot.crop).quotes[0];
      const v = q?.perKg.value ?? q?.perKg.modal ?? q?.perKg.min;
      if (v != null) bid = v;
    }
    if (bid == null) throw new Error("Couldn't read a bid. Ask him for the bid in rupees per kilo.");
    if (analysis.tripwirePerKg == null) return { error: "No price data for a tripwire." };
    return {
      ...checkBid({ bidPerKg: bid, tripwirePerKg: analysis.tripwirePerKg, kg: c.morning.lot.kg, ripeDaysLeft: c.morning.lot.ripeDaysLeft, spoilagePerDay: c.morning.lot.spoilagePerDay }),
      morningEstimatePerKg: analysis.mandis?.options[0].pricePerKg ?? null,
    };
  },
});
