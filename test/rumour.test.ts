import { expect, test } from "vitest";
import { scoreForward } from "../agent/lib/rumour";

test("₹25 pakka next week: unverified, outlier, irrelevant even if true", () => {
  const s = scoreForward({ text: "Bhav badhega! Next week tomato ₹25 kilo pakka. Mat becho abhi.", commodity: "tomato", referencePerKg: 12.5, shelfLifeDays: 3 });
  expect(s).toMatchObject({
    source_known: false,
    claims_certainty: true,
    urges_action: true,
    horizon_days: 7,
    horizon_vs_shelf_life: "beyond_shelf_life",
    claimed_per_kg: 25,
    ratio: 2,
    outlier_vs_volatility: "outlier",
    would_change_today_if_true: false,
    verdict: "unverified_and_irrelevant_today",
  });
});

test("a claim about tomorrow could matter", () => {
  const s = scoreForward({ text: "Kal tamatar ₹14 kilo milega", commodity: "tomato", referencePerKg: 12.5, shelfLifeDays: 3 });
  expect(s.verdict).toBe("unverified_could_matter");
  expect(s.outlier_vs_volatility).toBe("plausible");
});

test("no price in it", () => {
  expect(scoreForward({ text: "Mat becho! Share karo", commodity: "tomato", referencePerKg: 12.5, shelfLifeDays: 3 }).verdict).toBe("no_price_claim");
});
