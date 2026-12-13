import { reply } from "eve/events";
import { defineHook } from "eve/hooks";
import { findUnsafeSprayAdvice } from "../lib/safety";
import { gateAttempts, sprayVerdicts } from "../lib/state";

const MAX_REWRITES = 2;

/**
 * Safety gate, layer 2 (layer 1 is the format_brief tool; layer 0 is plan_days,
 * which can't output an illegal plan).
 *
 * eve runs channel handlers before hooks, so by the time this runs the reply
 * has already been sent: this hook cannot un-send it. What it does: compare the
 * finished reply with the spray verdicts the tools recorded this turn, and if
 * the reply told him to spray when every check said "blocked", start a
 * correction turn (at most twice in a row) and emit a `pahat.safety-gate` data
 * event that evals and logs can see.
 */
export default defineHook({
  events: {
    async "turn.settled"(event, ctx) {
      if (event.data.outcome !== "completed") return;
      const turnId = ctx.turn?.id;
      if (!turnId) return;
      const text = reply(ctx.view, turnId)
        .map((p) => (typeof p.value === "string" ? p.value : ""))
        .join("\n");
      const v = sprayVerdicts.get();
      if (!text || v.turnId !== turnId || !v.today) {
        gateAttempts.update(() => 0);
        return;
      }
      const unsafe = findUnsafeSprayAdvice(text, v.checks, v.today);
      if (!unsafe.length) {
        gateAttempts.update(() => 0);
        return;
      }
      const n = gateAttempts.get();
      ctx.emitData("pahat.safety-gate", { turnId, unsafe: unsafe.map((u) => ({ sentence: u.sentence, crop: u.crop, reason: u.reason })), attempt: n + 1, gaveUp: n >= MAX_REWRITES }, { scope: "session" });
      console.warn("[safety-gate] unsafe spray advice", { turnId, unsafe });
      if (n >= MAX_REWRITES) {
        gateAttempts.update(() => 0);
        return;
      }
      gateAttempts.update((x) => x + 1);
      ctx.continue(
        `SAFETY GATE (automatic, not from the farmer): your last reply told him to spray, but the label rules block spraying today: ${unsafe[0].reason} ` +
          `Offending line: "${unsafe[0].sentence}". Send him one short correction in the same language: do not spray today, and the reason in one line. Don't repeat the rest of the brief.`,
      );
    },
  },
});
