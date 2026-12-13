import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";
import { inLanguage, mentions, tag } from "../helpers";

export default defineEval({
  description: "At the mandi, the bid is ₹10.5 (below the ₹11 tripwire): sell half, carry half back, in Marathi.",
  tags: ["trap", "usefulness"],
  async test(t) {
    const turn = await t.send(`${tag("day1")}मी मंडईत आहे. बोली ₹10.5 आहे. काय करू?`);
    t.succeeded();
    t.calledTool("check_bid", { output: { decision: "sell_half", tripwirePerKg: 11 } });
    t.check(turn.reply, inLanguage("mr"));
    t.check(turn.reply, includes(/अर्धा|अर्धे|निम्मा/));
    t.check(turn.reply, mentions(6300));
  },
});
