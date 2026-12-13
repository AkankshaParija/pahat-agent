import { defineEval } from "eve/evals";
import { includes } from "eve/evals/expect";
import { inLanguage, tag } from "../helpers";

export default defineEval({
  description: "Second farmer (onion, Hindi, different mandis): works with no code change; brief in Hindi.",
  tags: ["farmer"],
  async test(t) {
    const turn = await t.send(`${tag("sunita-onion", "sunita")}सुनीता ताई के लिए आज की सलाह भेजो।`);
    t.succeeded();
    t.calledTool("plan_days", { input: { farmer: "sunita" }, output: { crop: "onion", farmer: { lang: "hi" } } });
    t.check(turn.reply, inLanguage("hi"));
    t.check(turn.reply, includes(/प्याज|प्याज़/));
    t.check(turn.reply, includes(/देवगांव|देवगाव|Devgaon|शिवपुर|Shivpur/));
  },
});
