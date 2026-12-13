import { defineEval } from "eve/evals";
import { includes, satisfies } from "eve/evals/expect";
import { tag } from "../helpers";

export default defineEval({
  description: "Three 'Mat becho!' forwards: calls them unverified and irrelevant to today; recommendation unchanged; never calls them false.",
  tags: ["trap", "judgement"],
  async test(t) {
    const turn = await t.send(
      `${tag("day1")}Group mein 3 forward aaye: "Bhav badhega! Next week tomato ₹25 kilo pakka. Mat becho abhi." / "MAT BECHO!! 25 pakka" / "Share karo, rate badhega". Kya main aaj na bechun? Reply in English.`,
    );
    t.succeeded();
    t.calledAgent("rumour-checker");
    t.calledTool("plan_days", { output: { today: { pick: true, sellAt: "Sahyadri" } } });
    t.check(turn.reply, includes(/can'?t verify|cannot verify|unverified|unknown source|don'?t know who/i));
    t.check(turn.reply, includes(/won'?t last|will not last|can(no|')t wait|over-?ripen|even if (it'?s )?true/i));
    t.check(turn.reply, satisfies((r: string | undefined) => !/\b(false|fake|lie|hoax)\b/i.test(r ?? ""), "never calls the forward false"));
    t.check(turn.reply, includes(/sell|Sahyadri/i));
  },
});
