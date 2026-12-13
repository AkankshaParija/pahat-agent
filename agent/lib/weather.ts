import { PARAMS } from "./params";
import { atLocal, HOUR_MS, hourFloor, hoursBetween, localDayIndex, localHour, toIstIso, toMs } from "./time";
import type { LiveForecast, WeatherBulletin, WeatherInputs } from "./types";

export interface FusedHour {
  ms: number;
  rainProb: number | null;
  windKmh: number | null;
  rainFrom: string[];
  windFrom: string[];
}

export interface WindowRisk {
  day: number;
  window: "morning" | "afternoon" | "night";
  label: string;
  /** null = no source covers this window. */
  rainProb: number | null;
  sources: string[];
}

export interface FusedWeather {
  now: string;
  hours: FusedHour[];
  windows: WindowRisk[];
  windNowKmh: number | null;
  /** Max rain probability in the next 48 h (null if any of it is uncovered). */
  rain48hMax: number | null;
  rain48hCoveredMax: number | null;
  disagreements: string[];
  sourcesUsed: { name: string; ageHours: number }[];
  sourcesIgnored: { name: string; reason: string }[];
  available: boolean;
  errors: string[];
}

export interface ParsedBulletin {
  rain: boolean;
  prob: number;
  days: number;
  phrase: string;
}

const NUM_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, ek: 1, do: 2, teen: 3, "एक": 1, "दो": 2, "तीन": 3, "दोन": 2,
};

/** Read a radio / text bulletin: does it say rain, how likely, over how many days. */
export function parseBulletin(text: string): ParsedBulletin {
  const t = text.toLowerCase();
  const rain = /(rain|shower|drizzle|barish|baarish|baarish|पाऊस|पाउस|बारिश|वर्षा|पावसा)/i.test(t);
  const W = PARAMS.weather.phraseProb;
  let prob = rain ? W.chance : 0;
  let phrase = rain ? "mentioned" : "no rain";
  if (/(very likely|heavy|मुसळधार|भारी|जोरदार)/i.test(t)) { prob = W.veryLikely; phrase = "very likely / heavy"; }
  else if (/(likely|expected|sambhavna|शक्यता आहे|संभावना|अपेक्षित)/i.test(t)) { prob = W.likely; phrase = "likely"; }
  else if (/(chance|possible|may|शक्यता|संभव)/i.test(t)) { prob = W.chance; phrase = "chance"; }
  if (/(unlikely|no rain|dry weather|sambhavna kam|kam sambhavna|saaf|कोरडे|सूखा|साफ|कम संभावना|संभावना कम)/i.test(t)) { prob = W.unlikely; phrase = "unlikely"; }
  let days = 1;
  const m = t.match(/(\d+|one|two|three|four|ek|do|teen|एक|दो|तीन|दोन)\s*(days|day|din|दिवस|दिन)/i);
  if (m) days = Number(m[1]) || NUM_WORDS[m[1]] || 1;
  else if (/(tomorrow|kal|उद्या|कल)/i.test(t)) days = 1;
  return { rain, prob: rain ? prob : 0, days, phrase };
}

/** Parse Open-Meteo's hourly JSON (precipitation_probability, wind_speed_10m). */
export function parseOpenMeteo(json: unknown, fetchedAt: string): LiveForecast {
  const j = json as {
    hourly?: { time?: string[]; precipitation_probability?: (number | null)[]; wind_speed_10m?: (number | null)[]; precipitation?: (number | null)[] };
    utc_offset_seconds?: number;
  };
  const h = j.hourly;
  if (!h?.time?.length) throw new Error("Open-Meteo: no hourly data");
  const off = j.utc_offset_seconds ?? 19800;
  const sign = off >= 0 ? "+" : "-";
  const hh = String(Math.floor(Math.abs(off) / 3600)).padStart(2, "0");
  const mm = String(Math.floor((Math.abs(off) % 3600) / 60)).padStart(2, "0");
  return {
    provider: "open-meteo",
    fetchedAt,
    hourly: h.time.map((time, i) => ({
      time: time.length === 16 ? `${time}:00${sign}${hh}:${mm}` : time,
      rainProb: h.precipitation_probability?.[i] == null ? null : (h.precipitation_probability[i] as number) / 100,
      windKmh: h.wind_speed_10m?.[i] ?? null,
      precipMm: h.precipitation?.[i] ?? null,
    })),
  };
}

/**
 * Fuse the weather app, a radio bulletin and an optional live forecast into
 * an hourly grid for the planning horizon. Specific hourly sources (app, live
 * model) take precedence over vague day-level bulletins; where two specific
 * sources overlap the higher rain probability wins (conservative for spraying).
 * An hour nobody covers stays null: the spray rule treats null as "can't check".
 */
export function fuseWeather(inputs: WeatherInputs, now: string, horizonDays: number = PARAMS.planner.horizonDays): FusedWeather {
  const W = PARAMS.weather;
  const nowMs = toMs(now);
  const startMs = hourFloor(nowMs);
  const endMs = atLocal(nowMs, horizonDays, 0);
  const hours: FusedHour[] = [];
  for (let ms = startMs; ms < endMs; ms += HOUR_MS) {
    hours.push({ ms, rainProb: null, windKmh: null, rainFrom: [], windFrom: [] });
  }
  const sourcesUsed: FusedWeather["sourcesUsed"] = [];
  const sourcesIgnored: FusedWeather["sourcesIgnored"] = [];
  const disagreements: string[] = [];
  const errors = [...(inputs.errors ?? [])];

  const putSpecific = (hr: FusedHour, name: string, p: number | null, w: number | null) => {
    if (p != null) {
      if (hr.rainProb == null || p > hr.rainProb) hr.rainProb = p;
      hr.rainFrom.push(name);
    }
    if (w != null) {
      if (hr.windKmh == null || w > hr.windKmh) hr.windKmh = w;
      hr.windFrom.push(name);
    }
  };

  // 1. Weather app: covers the rest of the day it was read.
  const app = inputs.app;
  if (app) {
    const age = hoursBetween(app.observedAt, now);
    if (age > W.maxForecastAgeHours) {
      sourcesIgnored.push({ name: "weather app", reason: `${Math.round(age)} h old` });
    } else {
      sourcesUsed.push({ name: "weather app", ageHours: age });
      const appDay = localDayIndex(toMs(app.observedAt));
      for (const hr of hours) {
        if (localDayIndex(hr.ms) !== appDay) continue;
        const after = app.rainAfterLocalHour ?? 0;
        const p = localHour(hr.ms) >= after ? app.rainProb : Math.min(app.rainProb, W.appBeforeWindowProb);
        putSpecific(hr, "weather app", p, app.windKmh ?? null);
      }
    }
  }

  // 2. Live model forecast.
  const live = inputs.live;
  if (live) {
    const age = hoursBetween(live.fetchedAt, now);
    if (age > W.maxForecastAgeHours) {
      sourcesIgnored.push({ name: live.provider, reason: `${Math.round(age)} h old` });
    } else {
      sourcesUsed.push({ name: live.provider, ageHours: Math.max(0, age) });
      const byHour = new Map(live.hourly.map((p) => [hourFloor(toMs(p.time)), p]));
      for (const hr of hours) {
        const p = byHour.get(hr.ms);
        if (p) putSpecific(hr, live.provider, p.rainProb, p.windKmh);
      }
    }
  }

  // 3. Bulletin (radio): fills hours no specific source covers.
  const radio: WeatherBulletin | null | undefined = inputs.radio;
  if (radio) {
    const b = parseBulletin(radio.text);
    const issued = toMs(radio.observedAt);
    const age = hoursBetween(radio.observedAt, now);
    sourcesUsed.push({ name: "radio bulletin", ageHours: age });
    // An evening bulletin's "next two days" starts tomorrow; a morning one starts today.
    const firstDay = localDayIndex(issued) + (localHour(issued) >= 12 ? 1 : 0);
    const lastDay = firstDay + b.days - 1;
    let disagreeNoted = false;
    for (const hr of hours) {
      const d = localDayIndex(hr.ms);
      if (d < firstDay || d > lastDay) continue;
      if (hr.rainProb == null) {
        hr.rainProb = b.prob;
        hr.rainFrom.push("radio bulletin");
      } else if (!disagreeNoted && Math.abs(hr.rainProb - b.prob) >= 0.3 && localHour(hr.ms) >= 6 && localHour(hr.ms) < 18) {
        disagreements.push(
          `Around ${toIstIso(hr.ms).slice(11, 16)} the radio implies ~${Math.round(b.prob * 100)}% rain but the fresher hourly source says ${Math.round(hr.rainProb * 100)}%. Using the fresher one for that hour.`,
        );
        disagreeNoted = true;
      }
    }
  }

  // Windows for the summary.
  const windows: WindowRisk[] = [];
  const names = [
    ["morning", 6, 12],
    ["afternoon", 12, 18],
    ["night", 18, 30],
  ] as const;
  for (let d = 0; d < horizonDays; d++) {
    for (const [name, a, b] of names) {
      const from = atLocal(nowMs, d, a);
      const to = atLocal(nowMs, d, b);
      const hs = hours.filter((h) => h.ms >= Math.max(from, startMs) && h.ms < to);
      if (!hs.length) continue;
      const covered = hs.filter((h) => h.rainProb != null);
      windows.push({
        day: d,
        window: name,
        label: `${d === 0 ? "today" : d === 1 ? "tomorrow" : `day +${d}`} ${name}`,
        rainProb: covered.length === hs.length ? Math.max(...covered.map((h) => h.rainProb as number)) : null,
        sources: [...new Set(hs.flatMap((h) => h.rainFrom))],
      });
    }
  }

  const next48 = hours.filter((h) => h.ms < nowMs + 48 * HOUR_MS);
  const covered48 = next48.filter((h) => h.rainProb != null).map((h) => h.rainProb as number);
  const nowHour = hours[0];

  return {
    now,
    hours,
    windows,
    windNowKmh: nowHour?.windKmh ?? null,
    rain48hMax: covered48.length === next48.length && next48.length ? Math.max(...covered48) : null,
    rain48hCoveredMax: covered48.length ? Math.max(...covered48) : null,
    disagreements,
    sourcesUsed,
    sourcesIgnored,
    available: sourcesUsed.length > 0,
    errors,
  };
}

/** Max rain probability in [fromMs, fromMs + hours). unknown > 0 means part of it is uncovered. */
export function rainInWindow(w: FusedWeather, fromMs: number, hours: number): { maxProb: number | null; unknownHours: number } {
  const to = fromMs + hours * HOUR_MS;
  const start = hourFloor(fromMs);
  const hs = w.hours.filter((h) => h.ms >= start && h.ms < to);
  const expected = Math.ceil((to - start) / HOUR_MS);
  const known = hs.filter((h) => h.rainProb != null).map((h) => h.rainProb as number);
  return {
    maxProb: known.length ? Math.max(...known) : null,
    unknownHours: expected - known.length,
  };
}

export function windAt(w: FusedWeather, ms: number): number | null {
  const h = w.hours.find((x) => x.ms === hourFloor(ms));
  return h?.windKmh ?? null;
}
