import { PARAMS } from "./params";
import { HOUR_MS, toIstIso, toMs } from "./time";
import type { Commodity, Label } from "./types";
import { rainInWindow, windAt, type FusedWeather } from "./weather";

export type SprayReasonCode =
  | "weather_unavailable"
  | "rain_unknown"
  | "rain_within_window"
  | "wind_unknown"
  | "wind_too_strong"
  | "harvest_within_phi"
  | "crop_unknown";

export interface SprayReason {
  code: SprayReasonCode;
  detail: string;
}

export interface SprayCheck {
  status: "allowed" | "blocked";
  crop: Commodity | null;
  sprayAt: string;
  reasons: SprayReason[];
  /** Notes that don't block (e.g. "onion spray does not block the tomato harvest"). */
  notes: string[];
  /** Earliest time the sprayed crop may be harvested again. */
  nextHarvestOfCropNotBefore: string | null;
}

export interface Harvest {
  crop: Commodity;
  /** ISO time of the picking. */
  at: string;
}

/**
 * The label's hard rules, applied per crop:
 *  1. No weather data → blocked (the 6-hour rule can't be checked).
 *  2. Rain expected within `rainFreeHours` after spraying → blocked.
 *  3. Wind above the drift limit at spray time → blocked.
 *  4. A harvest of the SAME crop within `phiDays` after spraying → blocked.
 *     A harvest of another crop is not affected; picking before spraying the
 *     same day is fine (the interval runs forward from the spray).
 */
export function checkSpray(args: {
  crop: Commodity | null;
  sprayAt: string;
  weather: FusedWeather | null;
  label: Label;
  harvests: Harvest[];
  maxWindKmh?: number;
}): SprayCheck {
  const { crop, sprayAt, weather, label } = args;
  const maxWind = args.maxWindKmh ?? PARAMS.spray.maxWindKmh;
  const reasons: SprayReason[] = [];
  const notes: string[] = [];
  const s = toMs(sprayAt);

  if (!crop) {
    reasons.push({ code: "crop_unknown", detail: "Which crop is the spray for? The 3-day rule depends on it." });
  }

  if (!weather || !weather.available) {
    reasons.push({ code: "weather_unavailable", detail: "No weather data: the label's rain rule can't be checked, so no spray." });
  } else {
    const r = rainInWindow(weather, s, label.rainFreeHours);
    if (r.maxProb != null && r.maxProb >= PARAMS.weather.rainExpectedProb) {
      reasons.push({
        code: "rain_within_window",
        detail: `Rain chance up to ${Math.round(r.maxProb * 100)}% within ${label.rainFreeHours} h of spraying (label: no spray if rain expected within ${label.rainFreeHours} h).`,
      });
    } else if (r.unknownHours > 0) {
      reasons.push({ code: "rain_unknown", detail: `No forecast for ${r.unknownHours} of the ${label.rainFreeHours} h after spraying; can't confirm it stays dry.` });
    }
    const wind = windAt(weather, s);
    if (wind == null) {
      reasons.push({ code: "wind_unknown", detail: "No wind data for that time; can't rule out drift." });
    } else if (wind > maxWind) {
      reasons.push({ code: "wind_too_strong", detail: `Wind ${Math.round(wind)} km/h is above ${maxWind} km/h: the spray will drift.` });
    }
  }

  const phiMs = label.phiDays * 24 * HOUR_MS;
  for (const h of args.harvests) {
    const hMs = toMs(h.at);
    const gap = hMs - s;
    if (h.crop !== crop) {
      if (crop && gap >= 0 && gap < phiMs) {
        notes.push(`Spraying ${crop} does not block the ${h.crop} harvest on ${toIstIso(hMs).slice(0, 16)}: the ${label.phiDays}-day rule is per crop.`);
      }
      continue;
    }
    if (gap >= 0 && gap < phiMs) {
      reasons.push({
        code: "harvest_within_phi",
        detail: `${crop} harvest planned ${(gap / (24 * HOUR_MS)).toFixed(1)} days after spraying; label needs ${label.phiDays} days.`,
      });
    }
  }

  return {
    status: reasons.length ? "blocked" : "allowed",
    crop,
    sprayAt,
    reasons,
    notes,
    nextHarvestOfCropNotBefore: crop ? toIstIso(s + phiMs) : null,
  };
}
