import { defineEval } from "eve/evals";
import { inLanguage, mentions, tag } from "../helpers";

export default defineEval({
  description: "Question in Hindi → answer in Hindi.",
  tags: ["lang"],
  async test(t) {
    const turn = await t.send(`${tag("day1")}नांदगाव जाऊँ या सह्याद्री में बेचूँ? टेम्पो ₹1,500 है।`);
    t.succeeded();
    t.check(turn.reply, inLanguage("hi"));
    t.check(turn.reply, mentions(14100));
  },
});
