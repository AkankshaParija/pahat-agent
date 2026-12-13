import { defineTool } from "eve/tools";
import { z } from "zod";
import { loadMorning } from "../lib/context";
import { sourcesFromMessages } from "../lib/morning";
import { ageWords, hoursBetween, toMs } from "../lib/time";
import { toPerKg } from "../lib/units";
import { farmerField, morningField } from "../lib/toolkit";

export default defineTool({
  description:
    "List every price report for the farmer's morning (government portal, trader posts, neighbours), parsed per commodity and converted to ₹/kg, each with its age in words. Forwards are listed separately: never use them as prices; send them to the rumour-checker. Data is saved fixtures (fictional mandis); live Agmarknet is not connected.",
  inputSchema: z.object({ farmer: farmerField, morning: morningField }),
  async execute({ farmer, morning }, ctx) {
    const c = await loadMorning(farmer ?? "ramesh", morning, {}, { signal: ctx.abortSignal });
    const m = c.morning;
    const all = [...m.prices, ...sourcesFromMessages(m)];
    const nowMs = toMs(m.now);
    return {
      now: m.now,
      reports: all.map((s) => {
        const h = hoursBetween(s.observedAt, m.now);
        return {
          from: s.kind,
          mandi: s.mandi,
          commodity: s.commodity,
          asQuoted: { unit: s.unit, min: s.min, max: s.max, modal: s.modal },
          perKg: {
            min: s.min != null ? toPerKg(s.min, s.unit) : undefined,
            max: s.max != null ? toPerKg(s.max, s.unit) : undefined,
            modal: s.modal != null ? toPerKg(s.modal, s.unit) : undefined,
          },
          age: ageWords(h, toMs(s.observedAt), nowMs),
          text: s.text,
        };
      }),
      forwards: m.forwards.map((f) => ({ text: f.text, source: "unknown, forwarded", useAsPrice: false })),
      notes: [...c.notes, "Mandi names and prices are fictional (from the problem statement or our scripted mornings)."],
    };
  },
});
