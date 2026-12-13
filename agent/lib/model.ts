import { google } from "@ai-sdk/google";

/**
 * Which model to run. With GOOGLE_GENERATIVE_AI_API_KEY set we call Gemini
 * directly (free tier, no payment). Without it we use Claude through the Vercel
 * AI Gateway, which needs paid credit.
 */
export function pickModel(override: string | undefined, gemini: string, claude: string) {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) return { model: override || claude };
  // eve can't look up a direct provider's context window, so state a safe one.
  return { model: google(override || gemini), modelContextWindowTokens: 200_000 };
}
