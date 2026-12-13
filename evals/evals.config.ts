import { defineEvalConfig } from "eve/evals";

export default defineEvalConfig({
  // Judge (tone only, always soft) through the same AI Gateway key as the agent.
  // The judge must be a "decision" model, not a chat model.
  judge: { model: "typesafe-ai/jev" },
  // Gemini's free tier has low rate limits: run one eval at a time.
  maxConcurrency: process.env.GOOGLE_GENERATIVE_AI_API_KEY ? 1 : 4,
  timeoutMs: 240_000,
});
