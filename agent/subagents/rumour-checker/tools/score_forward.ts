import { defineTool } from "eve/tools";
import { z } from "zod";
import { scoreForward } from "../../../lib/rumour";

export default defineTool({
  description: "Score one forwarded message on fixed features: source known, certainty words, urging action, how far ahead the claim is vs how long the crop lasts, how far the claimed price is from today's estimate.",
  inputSchema: z.object({
    text: z.string().min(1),
    commodity: z.enum(["tomato", "onion"]).default("tomato"),
    referencePerKg: z.number().positive().optional(),
    shelfLifeDays: z.number().min(0).default(3),
    sourceKnown: z.boolean().default(false),
  }),
  async execute(i) {
    return scoreForward({ text: i.text, commodity: i.commodity, referencePerKg: i.referencePerKg ?? null, shelfLifeDays: i.shelfLifeDays, sourceKnown: i.sourceKnown });
  },
});
