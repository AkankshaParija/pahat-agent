import { defineAgent } from "eve";
import { pickModel } from "../../lib/model";

export default defineAgent({
  description:
    "Quarantine for WhatsApp forwards and rumours (\"₹25 pakka next week, mat becho\"). Send it ONLY the forwarded text(s), the crop, today's price estimate in ₹/kg and how many days the crop can wait. It returns a structured verdict: is the source known, does it claim certainty, does it urge action, is the claim an outlier, and would it change today's decision even if true. It never sees the rest of the conversation.",
  // Cheaper, faster model: the work is a fixed checklist plus one tool call.
  ...pickModel(process.env.PAHAT_SUBAGENT_MODEL, "gemini-3.5-flash-lite", "anthropic/claude-haiku-5.5"),
  defaultTools: false,
});
