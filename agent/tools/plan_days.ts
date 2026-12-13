import { defineTool } from "eve/tools";
import { z } from "zod";
import { replanAroundFarmerSpray, slotTime, type Slot } from "../lib/plan";
import { recordSprayChecks, scorecard } from "../lib/state";
import { farmerField, loadAll, morningField, overridesField, planInputFrom } from "../lib/toolkit";

export default defineTool({
  description:
    "The main tool. Plans the next 4 days for the farmer by trying every combination of pick (which day), sell (which mandi), spray (which slot) and irrigate, dropping every plan that breaks a label rule, and pricing the rest in rupees. Returns today's decisions (pick? spray? pump? where to sell), every number for the brief (net ₹ per mandi, break-evens, tripwire, price age), why spraying is blocked, and the assumptions. Call it first for any morning brief. Re-call with overrides when the farmer corrects a number. If the farmer insists on spraying at a time the plan blocks, pass farmerWillSpray to re-plan the harvest around his choice.",
  inputSchema: z.object({
    farmer: farmerField,
    morning: morningField,
    overrides: overridesField,
    farmerWillSpray: z
      .object({
        crop: z.enum(["tomato", "onion"]),
        day: z.number().int().min(0).max(3).default(0),
        slot: z.enum(["early_morning", "after_picking", "evening"]).optional().describe("Omit if he didn't say: the best slot that day is chosen (usually after picking)."),
      })
      .optional()
      .describe("Only when the farmer has decided to spray anyway: re-plan around it."),
  }),
  async execute({ farmer, morning, overrides, farmerWillSpray }, ctx) {
    const { ctx: c, analysis: a } = await loadAll(farmer, morning, overrides, ctx.abortSignal);
    recordSprayChecks(
      ctx.session.turn.id,
      a.plan.spraySlots.map((s) => ({ crop: a.plan.sprayFor, at: s.at, status: s.status, reasons: s.reasons, source: "plan_days" })),
      a.now.slice(0, 10),
    );
    const sahyadriLike = a.mandis?.options[0];
    if (sahyadriLike) scorecard.update((s) => ({ ...s, lastPredictionPerKg: sahyadriLike.pricePerKg }));

    let replan = null;
    if (farmerWillSpray) {
      const input = planInputFrom(c, a);
      const slots: Slot[] = farmerWillSpray.slot ? [farmerWillSpray.slot] : ["early_morning", "after_picking", "evening"];
      const options = slots
        .map((sl) => slotTime(c.morning.now, farmerWillSpray.day, sl))
        .filter((at) => at >= c.morning.now)
        .map((at) => replanAroundFarmerSpray(input, at, farmerWillSpray.crop));
      if (!options.length) throw new Error("That time has already passed today.");
      // Best for him: most rupees, then fewest label risks.
      options.sort((x, y) => y.harvest.netRs - x.harvest.netRs || x.labelCheck.reasons.length - y.labelCheck.reasons.length);
      const r = options[0];
      replan = {
        hisSprayAt: r.sprayAt,
        crop: r.crop,
        labelSays: r.labelCheck.status,
        risks: r.labelCheck.reasons.map((x) => x.detail),
        pickInstead: r.harvest,
        costVsOurPlanRs: r.costVsPlanRs,
        noHarvestOfThisCropBefore: r.nextHarvestOfCropNotBefore,
        note: "His decision. State the risk ONCE, then help him do it as safely as possible. Do not tell him to spray.",
      };
      recordSprayChecks(ctx.session.turn.id, [{ crop: r.crop, at: r.sprayAt, status: r.labelCheck.status, reasons: r.labelCheck.reasons.map((x) => x.detail), source: "farmer_choice" }]);
    }

    const today = a.now.slice(0, 10);
    return {
      farmer: a.farmer,
      now: a.now,
      crop: a.crop,
      kg: a.kg,
      today: {
        pick: a.plan.pickToday,
        harvestDay: a.plan.harvestDay,
        sellAt: a.plan.sellAt,
        netRs: a.plan.netRs,
        spray: a.plan.spray ? { ...a.plan.spray, isToday: a.plan.spray.at.startsWith(today) } : null,
        sprayFor: a.plan.sprayFor,
        sprayBlockedTodayBecause: a.plan.sprayTodayBlockedBecause,
        nextAllowedSpraySlot: a.plan.spraySlots.find((s) => s.status === "allowed")?.at ?? null,
        pump: a.plan.irrigation,
      },
      mandis: a.mandis,
      wait: a.wait,
      tripwirePerKg: a.tripwirePerKg,
      priceAge: a.priceAgeWords,
      pricesStale: a.pricesStale,
      priceBand: a.prices[a.mandis?.best ?? ""]?.band ?? null,
      weather: {
        available: a.weather.available,
        windNowKmh: a.weather.windNowKmh,
        windows: a.weather.windows.slice(0, 6).map((w) => ({ when: w.label, rainPct: w.rainProb == null ? null : Math.round(w.rainProb * 100) })),
        disagreements: a.weather.disagreements,
        errors: a.weather.errors,
      },
      spraySlots: a.plan.spraySlots,
      plansTried: a.plan.enumerated,
      illegalPlansDropped: a.plan.illegalDropped,
      alternatives: a.plan.alternatives,
      forwards: a.forwards,
      farmerSprayReplan: replan,
      assumptions: a.assumptions,
      notes: [...c.notes, ...a.plan.notes],
    };
  },
});
