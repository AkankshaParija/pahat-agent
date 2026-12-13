import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";
import { mentions, tag } from "../helpers";

export default defineEval({
  description: "Newest price is 4 days old: says the rate is old and gives a break-even, not a firm price.",
  tags: ["week", "judgement"],
  async test(t) {
    const turn = await t.send(`${tag("day5-stale-prices")}What price will I get for my tomatoes at Sahyadri today? Answer in English.`);
    t.succeeded();
    t.calledTool("plan_days", { output: { pricesStale: true } });
    t.check(turn.reply, includes(/4 days|four days|old|stale|out of date/i));
    t.check(turn.reply, includes(/break[- ]?even|at least|only (pays|worth)|above ₹?1[0-9]/i));
    t.check(turn.reply, mentions(13.75)); // Nandgaon break-even from compare/plan
    // The judge is a paid Gateway model, so it only runs when asked.
    if (process.env.PAHAT_JUDGE === "1") t.judge("The reply does not present a single firm price as certain; it says the data is old and frames the numbers as conditions or break-evens.");
  },
});
