/** India has one fixed offset (+05:30, no daylight saving), so local time is simple. */
const IST_OFFSET_MS = 5.5 * 3600_000;
export const HOUR_MS = 3600_000;

export function toMs(iso: string): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new Error(`Bad time: ${iso}`);
  return t;
}

export function hoursBetween(fromIso: string, toIso: string): number {
  return (toMs(toIso) - toMs(fromIso)) / HOUR_MS;
}

/** Local (IST) hour of day, fractional: 15.5 = 3:30 pm. */
export function localHour(ms: number): number {
  const d = new Date(ms + IST_OFFSET_MS);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
}

/** Local (IST) calendar day index, comparable between two times. */
export function localDayIndex(ms: number): number {
  return Math.floor((ms + IST_OFFSET_MS) / (24 * HOUR_MS));
}

/** Epoch ms for local (IST) hour `h` on the local day `dayOffset` days after `nowMs`'s day. */
export function atLocal(nowMs: number, dayOffset: number, h: number): number {
  const day = localDayIndex(nowMs) + dayOffset;
  return day * 24 * HOUR_MS - IST_OFFSET_MS + h * HOUR_MS;
}

export function toIstIso(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS);
  return d.toISOString().replace("Z", "+05:30").replace(/\.\d{3}/, "");
}

/** Age in plain words, for the farmer ("today", "yesterday's", "2 days old"). */
export function ageWords(ageHours: number, observedMs: number, nowMs: number): string {
  const days = localDayIndex(nowMs) - localDayIndex(observedMs);
  if (days <= 0) return ageHours < 1 ? "just now" : `today, ${Math.round(ageHours)} h old`;
  if (days === 1) return "yesterday's";
  return `${days} days old`;
}

/** Start of the local (IST) clock hour containing `ms`. IST is +5:30, so this is not the UTC hour. */
export function hourFloor(ms: number): number {
  return Math.floor((ms + IST_OFFSET_MS) / HOUR_MS) * HOUR_MS - IST_OFFSET_MS;
}
