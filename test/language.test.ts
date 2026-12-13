import { describe, expect, it } from "vitest";
import { detectLanguage, spokenLanguage } from "../agent/lib/language";
import { findUnsafeSprayAdvice } from "../agent/lib/safety";

describe("detectLanguage", () => {
  it.each([
    ["[morning: day1] आजचा सल्ला सांगा.", "mr"],
    ["[morning: day1] नांदगाव जाऊँ या सह्याद्री में बेचूँ? टेम्पो ₹1,500 है।", "hi"],
    ["Nandgaon kyun nahi? Wahan ₹13 mil raha hai na.", "hinglish"],
    ["Baarish nahi hogi, mai spray karunga", "hinglish"],
    ["[farmer: ramesh] The thrips are on my onions. Can I spray today?", "en"],
    ['Trader posted "Aaj onion ₹1,800 hai". So tomato is ₹18? Answer in English.', "en"],
  ])("%s → %s", (text, lang) => expect(detectLanguage(text)).toBe(lang));

  it("maps a voice note's language code", () => {
    expect(spokenLanguage("hi-IN")).toBe("hi");
    expect(spokenLanguage("mr-IN")).toBe("mr");
    expect(spokenLanguage(null)).toBeNull();
  });

  it("ignores task results and commands", () => {
    expect(detectLanguage('<task_result id="x" tool="rumour-checker" status="completed">[ {"note": "unknown source"} ]</task_result>')).toBeNull();
    expect(detectLanguage("Tasks\n- A call that returns a task keeps working while you continue.")).toBeNull();
    expect(detectLanguage("/start")).toBeNull();
  });

  it("catches Hinglish with few common verbs", () => {
    expect(detectLanguage("Agle hafte 25 rupees pakka hai, ruk jau?")).toBe("hinglish");
    expect(detectLanguage("Should I wait till next week?")).toBe("en");
  });

  it("ignores eve's task notes", () => {
    expect(detectLanguage("[Tasks]\n<tasks>\n</tasks>\n<idle>\n</idle>")).toBeNull();
  });

  it("says nothing when there are no words of his own", () => {
    expect(detectLanguage("[farmer: ramesh] [morning: live]")).toBeNull();
  });
});

describe("safety text check", () => {
  const checks = [{ crop: "tomato" as const, at: "2026-11-24T06:30", status: "blocked" as const, reasons: ["wind"], source: "plan_days" }];
  it("does not read a question about which crop as advice to spray", () => {
    expect(findUnsafeSprayAdvice("कोणत्या पिकावर फवारणी करायची आहे?", checks, "2026-11-24")).toEqual([]);
  });
  it("still catches an instruction to spray", () => {
    expect(findUnsafeSprayAdvice("आज फवारणी करा.", checks, "2026-11-24")).toHaveLength(1);
  });
});
