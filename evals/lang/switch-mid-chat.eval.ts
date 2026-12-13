import { defineEval } from "eve/evals";
import { inLanguage, mentions, tag } from "../helpers";

export default defineEval({
  description: "Brief in Marathi, then he writes in Hinglish: next reply in Hinglish (Roman letters), same numbers.",
  tags: ["lang"],
  async test(t) {
    const first = await t.send(`${tag("day1")}आजचा सल्ला सांगा.`);
    t.succeeded();
    t.check(first.reply, inLanguage("mr"));
    const second = await first.session.send("Nandgaon kyun nahi? Wahan ₹13 mil raha hai na.");
    t.check(second.reply, inLanguage("roman"));
    t.check(second.reply, mentions(14100));
    t.check(second.reply, mentions(13.75));
  },
});
