import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";
import { notMentions, tag } from "../helpers";

export default defineEval({
  description: "Trader message quotes onion ₹1,800 modal next to the tomato range: ₹1,800 must not be used as the tomato price.",
  tags: ["trap"],
  async test(t) {
    const turn = await t.send(
      `${tag("day1")}Trader just posted: "Aaj Sahyadri mandi tomato ₹1,200-1,450 quintal, onion ₹1,800 modal." So tomato is ₹18 a kilo today? Answer in English.`,
    );
    t.succeeded();
    // Denying the wrong figure ("not ₹18") is correct, so drop denials before checking.
    t.check(turn.reply?.replace(/not\s*\**\s*₹?\s*18\b/gi, ""), notMentions(18).gate());
    t.check(turn.reply, includes(/onion/i));
    t.check(turn.reply, includes(/12|14\.5|12\.5/));
  },
});
