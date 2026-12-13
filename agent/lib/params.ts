/**
 * Every tunable number the engine uses, in one place.
 *
 * Each value is either cited (see agent/skills/*.md for the source) or marked
 * ASSUMPTION. Assumptions are model parameters the farmer (or a field expert)
 * can correct; nothing here is presented to Ramesh as an agronomic fact.
 */
export const PARAMS = {
  units: {
    /** 1 quintal = 100 kg (definition). */
    kgPerQuintal: 100,
  },

  prices: {
    /** ASSUMPTION: mandi prices lose half their weight every 24 h. */
    halfLifeHours: 24,
    /** Per-source reliability (weight before staleness) and bias. ASSUMPTION. */
    sources: {
      portal: { reliability: 1.0, biasFactor: 1.0 },
      // Traders tend to quote the top of the range: shade their figure down 2%.
      trader: { reliability: 0.8, biasFactor: 0.98 },
      // One person's report of one sale: real, but a single data point.
      neighbour: { reliability: 0.5, biasFactor: 1.0 },
      // Ramesh's own sale: as good as the portal.
      farmer: { reliability: 1.0, biasFactor: 1.0 },
      // Forwards never move the estimate. The rumour checker handles them.
      forward: { reliability: 0, biasFactor: 1.0 },
    },
    /** ASSUMPTION: minimum half-width of the price band, ₹/kg. */
    minBandHalfWidthPerKg: 0.5,
    /** Prices are shown to the farmer rounded to this step (₹/kg). */
    displayStepPerKg: 0.5,
    /** Above this age the rate counts as stale: give a break-even, not a firm price. */
    staleAfterHours: 72,
  },

  weather: {
    /**
     * ASSUMPTION (conservative): an hourly rain probability at or above this
     * counts as "rain expected" for the label's 6-hour rule.
     */
    rainExpectedProb: 0.3,
    /** ASSUMPTION: rain probability within 48 h at or above this → hold the pump. */
    holdIrrigationProb: 0.5,
    /** ASSUMPTION: the app's "X% after 3 pm" implies this low risk before 3 pm. */
    appBeforeWindowProb: 0.1,
    /** ASSUMPTION: words in a radio/text bulletin → probability. */
    phraseProb: { veryLikely: 0.8, likely: 0.6, chance: 0.4, unlikely: 0.15 },
    /** Forecasts older than this (hours) are not trusted for the 6-hour rule. */
    maxForecastAgeHours: 12,
  },

  spray: {
    /**
     * Wind above this (km/h) blocks spraying: drift. Common extension guidance
     * is to spray at roughly 3–10 mph (≈5–16 km/h) and not above ~10 mph.
     * Source: agent/skills/label-rules.md.
     */
    maxWindKmh: 15,
    /** Spray slots tried by the planner, local hour (IST). */
    slotsLocalHour: [6.5, 10.5, 17] as number[],
  },

  harvest: {
    /** Picking window, local hour (IST). Pick at 07:00–10:00, then go to the mandi. */
    startLocalHour: 7,
    endLocalHour: 10,
  },

  planner: {
    horizonDays: 4,
  },
} as const;

export type Params = typeof PARAMS;
