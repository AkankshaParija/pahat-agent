import { defineAgent } from "eve";
import { pahatMockModel } from "./lib/mock-model";
import { pickModel } from "./lib/model";

export default defineAgent({
  // Gemini (free) or Claude via the Gateway; PAHAT_MODEL overrides the model id.
  // PAHAT_MOCK_MODEL=1 swaps in a scripted plumbing-only model (no key needed).
  ...(process.env.PAHAT_MOCK_MODEL === "1"
    ? { model: pahatMockModel }
    : pickModel(process.env.PAHAT_MODEL, "gemini-3.5-flash-lite", "anthropic/claude-sonnet-5.5")),
  // A farmer's advisor needs no shell, file or web tools: only the typed tools
  // in agent/tools/, whose numbers come from agent/lib/.
  defaultTools: false,
});
