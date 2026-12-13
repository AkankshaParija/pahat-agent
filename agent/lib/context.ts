import { DEFAULT_MORNING, MORNINGS } from "./fixtures";
import { getProfile } from "./profiles";
import { HOUR_MS, toIstIso, toMs } from "./time";
import type { LiveForecast, Morning, Profile } from "./types";
import { parseOpenMeteo } from "./weather";

export interface MorningContext {
  profile: Profile;
  morning: Morning;
  mode: "fixture" | "live";
  live: LiveForecast | null;
  notes: string[];
}

export interface Overrides {
  /** Farmer corrections: "only 5% will spoil", "I have 10 quintals", "the spray is for onions". */
  spoilagePerDay?: number;
  kg?: number;
  sprayFor?: "tomato" | "onion" | null;
  ripeDaysLeft?: number;
}

export function listMornings(): string[] {
  return Object.keys(MORNINGS);
}

/** Fetch Open-Meteo hourly forecast (free, no key). Throws on failure. */
export async function fetchOpenMeteo(lat: number, lon: number, signal?: AbortSignal): Promise<LiveForecast> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&hourly=precipitation_probability,precipitation,wind_speed_10m&wind_speed_unit=kmh` +
    `&timezone=Asia%2FKolkata&forecast_days=5`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  signal?.addEventListener("abort", () => ctrl.abort());
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`open-meteo: HTTP ${res.status}`);
    return parseOpenMeteo(await res.json(), new Date().toISOString());
  } finally {
    clearTimeout(timer);
  }
}

/** Shift every timestamp in the morning by `deltaMs` (keeps the ages the same). */
function shiftMorning(m: Morning, deltaMs: number): Morning {
  const s = (iso: string) => toIstIso(toMs(iso) + deltaMs);
  return {
    ...m,
    now: s(m.now),
    prices: m.prices.map((p) => ({ ...p, observedAt: s(p.observedAt) })),
    messages: (m.messages ?? []).map((x) => ({ ...x, observedAt: s(x.observedAt) })),
  };
}

/**
 * Load the morning to reason about.
 * - A fixture id ("day1", ...) → fully deterministic, the fixture's own "now".
 * - "live" → now = the real clock, weather from Open-Meteo for the farmer's
 *   location. Prices are still the fixture's (re-stamped so their ages stay
 *   the same: live Agmarknet is not wired up). If Open-Meteo fails, fall back
 *   to the fixture's weather with its real (old) timestamps: the fusion then
 *   ignores it as stale, and spraying is blocked.
 */
export async function loadMorning(
  farmer = "ramesh",
  morningId?: string,
  overrides: Overrides = {},
  opts: { signal?: AbortSignal; fetchLive?: typeof fetchOpenMeteo } = {},
): Promise<MorningContext> {
  const profile = getProfile(farmer);
  const requested = morningId ?? process.env.PAHAT_MORNING ?? DEFAULT_MORNING[profile.id] ?? "day1";
  const notes: string[] = [];
  let mode: MorningContext["mode"] = "fixture";
  let live: LiveForecast | null = null;
  let morning: Morning;

  if (requested === "live") {
    mode = "live";
    const base = MORNINGS[DEFAULT_MORNING[profile.id] ?? "day1"];
    const nowMs = Math.floor(Date.now() / (15 * 60_000)) * 15 * 60_000;
    morning = shiftMorning(base, nowMs - toMs(base.now));
    try {
      live = await (opts.fetchLive ?? fetchOpenMeteo)(profile.location.lat, profile.location.lon, opts.signal);
      morning = { ...morning, weather: { app: null, radio: null, live: null } };
      notes.push("Weather: live Open-Meteo forecast.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      morning = { ...morning, weather: { ...base.weather, live: null, errors: [msg] } };
      const ageH = Math.round((nowMs - toMs(base.weather.app?.observedAt ?? base.now)) / HOUR_MS);
      notes.push(`Weather API failed (${msg}). Fell back to saved readings that are ${ageH} h old.`);
    }
    notes.push("Prices: saved data (live mandi feed not connected).");
  } else {
    const m = MORNINGS[requested];
    if (!m) throw new Error(`Unknown morning "${requested}". Known: ${listMornings().join(", ")}, live`);
    morning = m;
  }

  if (morning.farmer !== profile.id) {
    notes.push(`Morning "${morning.id}" was written for ${morning.farmer}; using it for ${profile.id}.`);
  }

  const lot = { ...morning.lot };
  if (overrides.spoilagePerDay != null) { lot.spoilagePerDay = overrides.spoilagePerDay; notes.push(`Farmer's correction: spoilage ${overrides.spoilagePerDay * 100}%/day.`); }
  if (overrides.kg != null) { lot.kg = overrides.kg; notes.push(`Farmer's correction: ${overrides.kg} kg.`); }
  if (overrides.ripeDaysLeft != null) { lot.ripeDaysLeft = overrides.ripeDaysLeft; notes.push(`Farmer's correction: over-ripens in ${overrides.ripeDaysLeft} days.`); }
  morning = { ...morning, lot };
  if (overrides.sprayFor !== undefined) morning = { ...morning, sprayFor: overrides.sprayFor };

  return { profile, morning, mode, live, notes };
}
