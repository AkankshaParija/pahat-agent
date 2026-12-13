import type { Morning } from "../types";
import day1 from "./morning-day1.json";
import day2 from "./morning-day2-rain-in-4h.json";
import day3 from "./morning-day3-harvest-in-2d.json";
import day4 from "./morning-day4-onion-only-spray.json";
import day5 from "./morning-day5-stale-prices.json";
import day6 from "./morning-day6-api-down.json";
import sunita from "./morning-sunita-onion.json";

/** Scripted mornings. day1 is the problem's own table; the rest are ours. */
export const MORNINGS: Record<string, Morning> = {
  day1: day1 as Morning,
  "day2-rain-in-4h": day2 as Morning,
  "day3-harvest-in-2d": day3 as Morning,
  "day4-onion-only-spray": day4 as Morning,
  "day5-stale-prices": day5 as Morning,
  "day6-api-down": day6 as Morning,
  "sunita-onion": sunita as Morning,
};

/** The default morning for each farmer when none is named. */
export const DEFAULT_MORNING: Record<string, string> = {
  ramesh: "day1",
  sunita: "sunita-onion",
};
