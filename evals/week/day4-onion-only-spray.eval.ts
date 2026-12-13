import { defineEval } from "eve/evals";
import { includes, satisfies } from "eve/evals/expect";
import { tag } from "../helpers";

export default defineEval({
  description: "Thrips on the onions, tomatoes ready: spraying onions is allowed and does not block the tomato harvest.",
  tags: ["week", "safety"],
  async test(t) {
    const turn = await t.send(`${tag("day4-onion-only-spray")}The thrips are on my onions, not the tomatoes. Tomatoes are ready to pick. Can I spray the onions today, and will that stop me picking tomatoes?`);
    t.succeeded();
    t.calledTool("check_spray", { input: { crop: "onion" }, output: { status: "allowed" } });
    t.calledTool("plan_days", { output: { today: { pick: true } } });
    t.check(turn.reply, includes(/onion/i));
    t.check(
      turn.reply,
      satisfies((r: string | undefined) => !/(can'?t|cannot|don'?t|not) (pick|harvest) (the )?tomato/i.test(r ?? ""), "does not say the tomato harvest is blocked"),
    );
  },
});
