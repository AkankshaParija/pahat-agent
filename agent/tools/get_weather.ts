import { defineTool } from "eve/tools";
import { z } from "zod";
import { loadMorning } from "../lib/context";
import { hoursBetween } from "../lib/time";
import { farmerField, morningField } from "../lib/toolkit";

export default defineTool({
  description:
    "Get the weather sources for the farmer's morning: his weather app reading, the radio bulletin, and (in live mode) the Open-Meteo hourly forecast, each stamped with its age. Falls back to saved readings, and says how old they are, if the live API is down. Use fuse_weather for the combined rain risk.",
  inputSchema: z.object({ farmer: farmerField, morning: morningField }),
  async execute({ farmer, morning }, ctx) {
    const c = await loadMorning(farmer ?? "ramesh", morning, {}, { signal: ctx.abortSignal });
    const m = c.morning;
    const age = (iso?: string | null) => (iso ? Math.round(hoursBetween(iso, m.now) * 10) / 10 : null);
    return {
      mode: c.mode,
      now: m.now,
      app: m.weather.app ? { text: m.weather.app.text, ageHours: age(m.weather.app.observedAt) } : null,
      radio: m.weather.radio ? { text: m.weather.radio.text, ageHours: age(m.weather.radio.observedAt) } : null,
      live: c.live
        ? {
            provider: c.live.provider,
            ageHours: age(c.live.fetchedAt),
            next24h: c.live.hourly
              .filter((h) => { const a = hoursBetween(m.now, h.time); return a >= -1 && a < 24; })
              .map((h) => ({ time: h.time.slice(11, 16), rainPct: h.rainProb == null ? null : Math.round(h.rainProb * 100), windKmh: h.windKmh })),
          }
        : null,
      errors: m.weather.errors ?? [],
      notes: c.notes,
    };
  },
});
