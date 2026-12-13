import { defineState } from "eve/context";

export interface RecordedSprayCheck {
  crop: string | null;
  at: string;
  status: "allowed" | "blocked";
  reasons: string[];
  source: string;
}

export interface ScoreEntry {
  date: string;
  predictedPerKg: number;
  actualPerKg: number;
  errorPerKg: number;
  sentence: string;
}

/** Spray verdicts the tools produced this session: the safety gate reads these. */
export const sprayVerdicts = defineState<{ turnId: string | null; today: string | null; checks: RecordedSprayCheck[] }>(
  "pahat.sprayVerdicts",
  () => ({ turnId: null, today: null, checks: [] }),
);

/** How many times the safety gate has sent the agent back in a row. */
export const gateAttempts = defineState<number>("pahat.gateAttempts", () => 0);

/** The scorecard of past calls: what we predicted vs what he got. */
export const scorecard = defineState<{ lastPredictionPerKg: number | null; entries: ScoreEntry[] }>(
  "pahat.scorecard",
  () => ({ lastPredictionPerKg: null, entries: [] }),
);

export function recordSprayChecks(turnId: string, checks: RecordedSprayCheck[], today?: string): void {
  sprayVerdicts.update((s) => ({
    turnId,
    today: today ?? (s.turnId === turnId ? s.today : null) ?? checks[0]?.at.slice(0, 10) ?? null,
    checks: s.turnId === turnId ? [...s.checks, ...checks].slice(-50) : checks.slice(-50),
  }));
}
