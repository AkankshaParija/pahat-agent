/**
 * PLUMBING-ONLY scripted model, used when PAHAT_MOCK_MODEL=1 (never by
 * default). It calls plan_days and format_brief like the real agent would and
 * replies with an English summary built from the tool output. It proves the
 * eval → server → tools → state → hook wiring works without a model key. It
 * does NOT test language, tone or judgement: those evals need a real model.
 */
import { mockModel } from "eve/evals";

function tagValue(msg: string, key: string): string | undefined {
  return msg.match(new RegExp(`\\[${key}:\\s*([^\\]]+)\\]`))?.[1]?.trim();
}

export const pahatMockModel = mockModel({
  modelId: "pahat-plumbing-mock",
  provider: "pahat-fixtures",
  respond: ({ lastUserMessage, toolResults }) => {
    const msg = String(lastUserMessage ?? "");
    const farmer = tagValue(msg, "farmer") ?? "ramesh";
    const morning = tagValue(msg, "morning");
    const plan = toolResults.find((r) => r.name === "plan_days")?.output as any;
    if (!plan) return { toolCalls: [{ name: "plan_days", input: { farmer, morning } }] };
    const brief = toolResults.find((r) => r.name === "format_brief");
    const lines = [
      `Pick today: ${plan.today.pick ? "yes" : "no"}.`,
      `Spray today: don't spray. ${plan.today.sprayBlockedTodayBecause?.[0] ?? ""}`.trim(),
      `Pump: ${plan.today.pump.action}.`,
      `Sell at ${plan.today.sellAt}: about ₹${plan.mandis?.options?.[0]?.net} (${plan.priceAge} rate).`,
      `If the bid is under ₹${plan.tripwirePerKg}/kg, sell half today.`,
    ];
    if (!brief) return { toolCalls: [{ name: "format_brief", input: { farmer, morning, lines, sprayRecommendation: null } }] };
    return lines.join("\n");
  },
});
