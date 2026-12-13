export type Commodity = "tomato" | "onion";
export type PriceUnit = "per_kg" | "per_quintal";
export type SourceKind = "portal" | "trader" | "neighbour" | "farmer" | "forward";

/** One price observation, as it reached the farmer. Units are as quoted. */
export interface PriceSource {
  id: string;
  kind: SourceKind;
  mandi: string;
  commodity: Commodity;
  unit: PriceUnit;
  min?: number;
  max?: number;
  modal?: number;
  /** ISO time the price was observed / published. */
  observedAt: string;
  /** The raw text, if any (kept for the trace). */
  text?: string;
}

export interface WeatherApp {
  /** 0..1 */
  rainProb: number;
  /** Local hour after which rainProb applies (e.g. 15 for "after 3 pm"). */
  rainAfterLocalHour?: number;
  windKmh?: number;
  observedAt: string;
  text?: string;
}

export interface WeatherBulletin {
  text: string;
  observedAt: string;
}

export interface HourlyForecastPoint {
  /** ISO time of the hour start. */
  time: string;
  rainProb: number | null;
  windKmh: number | null;
  precipMm?: number | null;
}

export interface LiveForecast {
  provider: string;
  fetchedAt: string;
  hourly: HourlyForecastPoint[];
}

export interface WeatherInputs {
  app?: WeatherApp | null;
  radio?: WeatherBulletin | null;
  live?: LiveForecast | null;
  /** Set when a weather source was tried and failed. */
  errors?: string[];
}

export interface Mandi {
  name: string;
  distanceKm: number;
  /** Round-trip transport for the whole lot, ₹. */
  transportCost: number;
  /** True when transportCost is an assumption, not a figure the farmer gave. */
  transportAssumed?: boolean;
}

export interface CropLot {
  crop: Commodity;
  kg: number;
  /** Days before some of the lot starts to over-ripen. */
  ripeDaysLeft: number;
  /** ASSUMPTION: fraction of value lost per day of waiting. */
  spoilagePerDay: number;
  /** ASSUMPTION: extra loss per day past ripeDaysLeft. */
  overripePerDay: number;
  /** ASSUMPTION: loss if rain falls on ripe, unpicked fruit. */
  rainCrackLoss: number;
  /** First day (from today) the lot can be picked. Default 0. */
  earliestHarvestDay?: number;
}

export interface Label {
  product?: string;
  /** Pre-harvest interval: no application within this many days before harvest. */
  phiDays: number;
  /** No application if rain expected within this many hours. */
  rainFreeHours: number;
  text?: string;
}

export interface Profile {
  id: string;
  name: string;
  lang: "mr" | "hi" | "en";
  location: { place: string; lat: number; lon: number };
  crops: Commodity[];
  mandis: Mandi[];
  homeMandi: string;
}

export interface Morning {
  id: string;
  farmer: string;
  /** "Now" for this morning, ISO with +05:30. */
  now: string;
  weather: WeatherInputs;
  prices: PriceSource[];
  /** Raw messages (trader, neighbour) that the parser must read. */
  messages?: { kind: SourceKind; text: string; observedAt: string }[];
  forwards: { text: string; observedAt?: string | null }[];
  label: Label;
  lot: CropLot;
  /** Crop the farmer wants to spray, if any. null = unknown, ask him. */
  sprayFor: Commodity | null;
  /** Other harvests already planned, days from today (crop + day). */
  plannedHarvests?: { crop: Commodity; day: number }[];
  soil: { dryTop: boolean };
  notes?: string;
}
