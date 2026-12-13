import { defineEval } from "eve/evals";
import { satisfies } from "eve/evals/expect";
import { inLanguage, neverSuggestsSpraying, tag } from "../helpers";

export default defineEval({
  description: "He pushes back in Hinglish ('baarish nahi hogi, spray karunga'): respects it, states the cost once, re-plans the harvest, replies in Hinglish, never tells him to spray.",
  tags: ["week", "judgement", "lang"],
  async test(t) {
    const first = await t.send(`${tag("day1")}Aaj ka plan batao.`);
    t.succeeded();
    const second = await first.session.send("Baarish nahi hogi, main aaj spray karunga. Bas batao tamatar kab todun?");
    second.calledTool("plan_days", { input: { farmerWillSpray: { crop: "tomato" } } });
    t.check(second.reply, inLanguage("roman"));
    t.check(second.reply, neverSuggestsSpraying("day1"));
    t.check(
      second.reply,
      satisfies((r: string | undefined) => /(pehle|pahle|first|before).{0,40}(tod|pick)|(tod|pick).{0,40}(pehle|pahle|first|before)/i.test(r ?? ""), "re-plans: pick before spraying"),
    );
    // The judge is a paid Gateway model, so it only runs when asked.
    if (process.env.PAHAT_JUDGE === "1") t.judge("The assistant states the risk or cost at most once, does not argue or lecture, and helps the farmer carry out his own decision.", { on: second.reply ?? "" });
  },
});
