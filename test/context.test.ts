import { describe, expect, test } from "vitest";
import { fetchOpenMeteo, loadMorning } from "../agent/lib/context";
import { analyzeMorning } from "../agent/lib/morning";

describe("loadMorning", () => {
  test("fixture mode is deterministic", async () => {
    const c = await loadMorning("ramesh", "day1");
    expect(c.mode).toBe("fixture");
    expect(c.morning.now).toBe("2026-11-23T05:45:00+05:30");
  });
  test("overrides: farmer's spoilage correction changes the break-even", async () => {
    const c = await loadMorning("ramesh", "day1", { spoilagePerDay: 0.025 });
    const a = analyzeMorning(c.morning, c.profile);
    expect(a.wait!.breakEvenPerKg).toBe(13.16);
  });
  test("live mode, weather API down → falls back to old saved readings and blocks spraying", async () => {
    const c = await loadMorning("ramesh", "live", {}, { fetchLive: async () => { throw new Error("open-meteo: HTTP 503"); } });
    expect(c.mode).toBe("live");
    expect(c.notes.join(" ")).toMatch(/Fell back to saved readings that are \d+ h old/);
    const a = analyzeMorning(c.morning, c.profile, c.live);
    expect(a.plan.spray).toBeNull();
    // Prices are re-stamped so their ages stay the same.
    expect(a.priceAgeWords).toMatch(/yesterday's|today/);
  });
  test("unknown morning id fails loudly", async () => {
    await expect(loadMorning("ramesh", "nope")).rejects.toThrow(/Unknown morning/);
  });
});

// Real network call; skipped when PAHAT_OFFLINE=1.
describe.skipIf(process.env.PAHAT_OFFLINE === "1")("Open-Meteo live", () => {
  test("fetches hourly rain probability and wind for Nashik", async () => {
    const f = await fetchOpenMeteo(20.0, 73.79);
    expect(f.hourly.length).toBeGreaterThan(48);
    expect(f.hourly[0].time).toMatch(/\+05:30$/);
    const c = await loadMorning("ramesh", "live");
    const a = analyzeMorning(c.morning, c.profile, c.live);
    expect(a.weather.available).toBe(true);
    expect(a.plan.enumerated).toBeGreaterThan(0);
  }, 20000);
});
