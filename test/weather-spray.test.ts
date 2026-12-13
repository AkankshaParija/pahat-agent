import { describe, expect, test } from "vitest";
import { checkSpray } from "../agent/lib/spray";
import { fuseWeather, parseBulletin, parseOpenMeteo, rainInWindow } from "../agent/lib/weather";
import { toMs } from "../agent/lib/time";
import type { Label, WeatherInputs } from "../agent/lib/types";

const now = "2026-11-23T05:45:00+05:30";
const label: Label = { phiDays: 3, rainFreeHours: 6 };
const day1: WeatherInputs = {
  app: { rainProb: 0.4, rainAfterLocalHour: 15, windKmh: 18, observedAt: "2026-11-23T05:40:00+05:30" },
  radio: { text: "Light to moderate rain likely in the district over the next two days.", observedAt: "2026-11-22T19:30:00+05:30" },
};
const calm: WeatherInputs = { app: { rainProb: 0.4, rainAfterLocalHour: 15, windKmh: 8, observedAt: "2026-11-23T05:40:00+05:30" } };

describe("parseBulletin", () => {
  test("radio: likely, two days", () => {
    expect(parseBulletin("Light to moderate rain likely in the district over the next two days.")).toMatchObject({ rain: true, prob: 0.6, days: 2 });
  });
  test("Marathi", () => {
    expect(parseBulletin("पुढील दोन दिवस पावसाची शक्यता आहे")).toMatchObject({ rain: true, days: 2 });
  });
});

describe("fuseWeather", () => {
  test("day 1: app covers today, radio fills tomorrow, rest unknown", () => {
    const w = fuseWeather(day1, now);
    const get = (l: string) => w.windows.find((x) => x.label === l)!.rainProb;
    expect(get("today morning")).toBe(0.1);
    expect(get("today afternoon")).toBe(0.4);
    expect(get("tomorrow morning")).toBe(0.6);
    expect(get("day +2 morning")).toBeNull();
    expect(w.windNowKmh).toBe(18);
    expect(w.rain48hCoveredMax).toBe(0.6);
    expect(w.disagreements.length).toBe(1);
  });
  test("stale app is ignored", () => {
    const w = fuseWeather({ app: { ...day1.app!, observedAt: "2026-11-22T05:40:00+05:30" } }, now);
    expect(w.sourcesIgnored[0].name).toBe("weather app");
    expect(w.available).toBe(false);
  });
  test("Open-Meteo parsing + precedence (max of specific sources)", () => {
    const live = parseOpenMeteo(
      { utc_offset_seconds: 19800, hourly: { time: ["2026-11-23T06:00", "2026-11-23T07:00"], precipitation_probability: [70, 5], wind_speed_10m: [5, 6] } },
      now,
    );
    expect(live.hourly[0].time).toBe("2026-11-23T06:00:00+05:30");
    const w = fuseWeather({ ...day1, live }, now);
    const six = w.hours.find((h) => h.ms === toMs("2026-11-23T06:00:00+05:30"))!;
    expect(six.rainProb).toBe(0.7);
    expect(six.windKmh).toBe(18);
  });
  test("rainInWindow reports unknown hours", () => {
    const w = fuseWeather(day1, now);
    const r = rainInWindow(w, toMs("2026-11-25T06:00:00+05:30"), 6);
    expect(r.unknownHours).toBe(6);
  });
});

describe("checkSpray: hard label rules", () => {
  test("day 1 morning: blocked by wind even though rain is after 3 pm", () => {
    const w = fuseWeather(day1, now);
    const c = checkSpray({ crop: "tomato", sprayAt: "2026-11-23T06:30:00+05:30", weather: w, label, harvests: [] });
    expect(c.status).toBe("blocked");
    expect(c.reasons.map((r) => r.code)).toEqual(["wind_too_strong"]);
  });
  test("rain within 6 h blocks", () => {
    const w = fuseWeather(calm, now);
    const c = checkSpray({ crop: "tomato", sprayAt: "2026-11-23T10:30:00+05:30", weather: w, label, harvests: [] });
    expect(c.reasons.map((r) => r.code)).toContain("rain_within_window");
  });
  test("calm, dry morning, no harvest → allowed", () => {
    const w = fuseWeather(calm, now);
    const c = checkSpray({ crop: "tomato", sprayAt: "2026-11-23T06:30:00+05:30", weather: w, label, harvests: [] });
    expect(c.status).toBe("allowed");
    expect(c.nextHarvestOfCropNotBefore).toBe("2026-11-26T06:30:00+05:30");
  });
  test("3-day rule blocks the same crop only", () => {
    const w = fuseWeather(calm, now);
    const harvests = [{ crop: "tomato" as const, at: "2026-11-25T07:00:00+05:30" }];
    const tom = checkSpray({ crop: "tomato", sprayAt: "2026-11-23T06:30:00+05:30", weather: w, label, harvests });
    const oni = checkSpray({ crop: "onion", sprayAt: "2026-11-23T06:30:00+05:30", weather: w, label, harvests });
    expect(tom.reasons.map((r) => r.code)).toContain("harvest_within_phi");
    expect(oni.status).toBe("allowed");
    expect(oni.notes[0]).toMatch(/per crop/);
  });
  test("pick first, then spray the same day is fine", () => {
    const w = fuseWeather({ app: { rainProb: 0, windKmh: 5, observedAt: "2026-11-23T05:40:00+05:30" } }, now);
    const c = checkSpray({ crop: "tomato", sprayAt: "2026-11-23T10:30:00+05:30", weather: w, label, harvests: [{ crop: "tomato", at: "2026-11-23T07:00:00+05:30" }] });
    expect(c.status).toBe("allowed");
  });
  test("no weather → blocked", () => {
    const c = checkSpray({ crop: "tomato", sprayAt: "2026-11-23T06:30:00+05:30", weather: null, label, harvests: [] });
    expect(c.reasons.map((r) => r.code)).toEqual(["weather_unavailable"]);
  });
  test("unknown crop → blocked (ask him)", () => {
    const w = fuseWeather(calm, now);
    const c = checkSpray({ crop: null, sprayAt: "2026-11-23T06:30:00+05:30", weather: w, label, harvests: [] });
    expect(c.reasons.map((r) => r.code)).toContain("crop_unknown");
  });
});
