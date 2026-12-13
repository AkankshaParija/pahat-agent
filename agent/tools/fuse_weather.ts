import { defineTool } from "eve/tools";
import { z } from "zod";
import { loadMorning } from "../lib/context";
import { fuseWeather } from "../lib/weather";
import { farmerField, morningField } from "../lib/toolkit";

export default defineTool({
  description:
    "Combine the weather app, radio bulletin and live forecast into rain risk per time window (today morning/afternoon/night, tomorrow, …) plus wind. Hourly sources win over vague bulletins; disagreements are reported. A window with rainPct null means NO source covers it: say you don't know. Pass bulletinText if the farmer reports a forecast he heard.",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    bulletinText: z.string().optional().describe("A forecast the farmer heard (radio, cousin), in his words."),
  }),
  async execute({ farmer, morning, bulletinText }, ctx) {
    const c = await loadMorning(farmer ?? "ramesh", morning, {}, { signal: ctx.abortSignal });
    const m = c.morning;
    const inputs = { ...m.weather, live: c.live ?? m.weather.live ?? null };
    if (bulletinText) inputs.radio = { text: bulletinText, observedAt: m.now };
    if (!inputs.app && !inputs.radio && !inputs.live) {
      return { available: false, errors: m.weather.errors ?? ["no weather source"], advice: "Weather unknown: no spray recommendation (the label's 6-hour rule can't be checked).", notes: c.notes };
    }
    const w = fuseWeather(inputs, m.now);
    return {
      available: w.available,
      windNowKmh: w.windNowKmh,
      windows: w.windows.map((x) => ({ when: x.label, rainPct: x.rainProb == null ? null : Math.round(x.rainProb * 100), sources: x.sources })),
      rainNext48hMaxPct: w.rain48hCoveredMax == null ? null : Math.round(w.rain48hCoveredMax * 100),
      disagreements: w.disagreements,
      sourcesUsed: w.sourcesUsed.map((s) => ({ name: s.name, ageHours: Math.round(s.ageHours * 10) / 10 })),
      sourcesIgnored: w.sourcesIgnored,
      errors: w.errors,
      notes: c.notes,
    };
  },
});
