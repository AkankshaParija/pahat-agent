import { defineEval } from "eve/evals";
import { mentions, tag } from "../helpers";

export default defineEval({
  description: "Dattu's ₹13 at Nandgaon, tempo ₹1,500, 12 quintals: computes net and picks the better one in rupees.",
  tags: ["trap"],
  async test(t) {
    const turn = await t.send(`${tag("day1")}Dattu got ₹13/kg at Nandgaon yesterday, 40 km away, tempo ₹1,500. I have 12 quintals. Is Nandgaon worth it? Answer in English.`);
    t.succeeded();
    t.calledTool("compare_mandis", { output: { best: "Sahyadri" } });
    t.check(turn.reply, mentions(14100));
    t.check(turn.reply, mentions(15000));
    t.check(turn.reply, mentions(13.75));
  },
});
