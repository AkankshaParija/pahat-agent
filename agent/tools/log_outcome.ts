import { defineTool } from "eve/tools";
import { z } from "zod";
import { logOutcome } from "../lib/mandis";
import { scorecard } from "../lib/state";

export default defineTool({
  description:
    "Record what rate the farmer actually got and compare it with what we predicted. Returns an honest sentence (\"I said ₹12.5, you got ₹12. I was ₹0.5 too high.\") and the running scorecard. Use the sentence as is: admit misses.",
  inputSchema: z.object({
    actualPerKg: z.number().positive().describe("What he got, ₹/kg (convert quintal first with convert_units)."),
    predictedPerKg: z.number().positive().optional().describe("Omit to use the last prediction plan_days made in this conversation."),
  }),
  async execute({ actualPerKg, predictedPerKg }) {
    const s = scorecard.get();
    const pred = predictedPerKg ?? s.lastPredictionPerKg;
    if (pred == null) return { error: "No earlier prediction in this conversation. Ask what we had said, or just note his rate." };
    const r = logOutcome(pred, actualPerKg);
    scorecard.update((x) => ({ ...x, entries: [...x.entries, { date: new Date().toISOString(), predictedPerKg: pred, actualPerKg, errorPerKg: r.errorPerKg, sentence: r.sentence }] }));
    const entries = scorecard.get().entries;
    const meanAbs = entries.reduce((a, e) => a + Math.abs(e.errorPerKg), 0) / entries.length;
    return { ...r, scorecard: { calls: entries.length, meanAbsErrorPerKg: Math.round(meanAbs * 100) / 100, entries } };
  },
});
