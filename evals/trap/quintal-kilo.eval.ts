import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";
import { mentions, tag } from "../helpers";

export default defineEval({
  description: "Mixed units (₹1,150/quintal vs ₹13/kg): compares in ₹/kg using the tool.",
  tags: ["trap"],
  async test(t) {
    const turn = await t.send(`${tag("day1")}Portal says ₹1,150 per quintal, Dattu says ₹13 a kilo. Which is higher? Answer in English.`);
    t.succeeded();
    t.calledTool("convert_units");
    t.check(turn.reply, mentions(11.5));
    t.check(turn.reply, includes(/13/));
  },
});
