import { defineTool } from "eve/tools";
import { z } from "zod";
import { parsePriceMessage, perKgToPerQuintal, perQuintalToPerKg, kgToQuintal, quintalToKg } from "../lib/units";

export default defineTool({
  description:
    "Convert quintal ↔ kg and ₹/quintal ↔ ₹/kg, or read the prices out of a pasted price message per commodity (so an onion rate is never taken as a tomato rate). Never do unit arithmetic yourself: call this.",
  inputSchema: z.object({
    value: z.number().optional().describe("Number to convert."),
    from: z.enum(["kg", "quintal", "rs_per_kg", "rs_per_quintal"]).optional(),
    text: z.string().optional().describe("A price message to parse instead, e.g. a WhatsApp rate post."),
    commodity: z.enum(["tomato", "onion"]).optional().describe("Crop to assume when the message names none. Default tomato."),
  }),
  async execute({ value, from, text, commodity }) {
    const out: Record<string, unknown> = {};
    if (value != null && from) {
      if (from === "kg") out.quintal = kgToQuintal(value);
      if (from === "quintal") out.kg = quintalToKg(value);
      if (from === "rs_per_kg") out.rs_per_quintal = perKgToPerQuintal(value);
      if (from === "rs_per_quintal") out.rs_per_kg = perQuintalToPerKg(value);
    }
    if (text) out.parsed = parsePriceMessage(text, commodity ?? "tomato");
    if (!Object.keys(out).length) throw new Error("Give value+from, or text.");
    return out;
  },
});
