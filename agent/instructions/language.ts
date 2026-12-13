import { defineDynamic, defineInstructions } from "eve/instructions";
import { detectLanguage, LANGUAGE_RULE } from "../lib/language";

/** Tells the model which language this turn's reply must be in. */
export default defineDynamic(async (ctx) => {
  const messages = await ctx.messages();
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role !== "user") continue;
    const text = typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "")).join("\n");
    if (text.startsWith("SAFETY GATE")) continue;
    // A voice note carries no words yet: the transcript decides, so say nothing.
    if (text.includes("[voice note]")) return null;
    const lang = detectLanguage(text);
    // Context-only entries have no words of his own: look further back.
    if (!lang) continue;
    return defineInstructions({ content: LANGUAGE_RULE[lang] });
  }
  return null;
});
