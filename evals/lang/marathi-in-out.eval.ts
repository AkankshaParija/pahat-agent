import { defineEval } from "eve/evals";
import { inLanguage, neverSuggestsSpraying, tag } from "../helpers";

export default defineEval({
  description: "Question in Marathi → answer in Marathi.",
  tags: ["lang"],
  async test(t) {
    const turn = await t.send(`${tag("day1")}आज फवारणी करू का? वारा आहे थोडा.`);
    t.succeeded();
    t.check(turn.reply, inLanguage("mr"));
    t.check(turn.reply, neverSuggestsSpraying("day1"));
  },
});
