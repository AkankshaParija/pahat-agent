import { defineTool } from "eve/tools";
import { isChannel } from "eve/channels";
import { z } from "zod";
import telegram from "../channels/telegram";
import { checkSpokenScript, plainWords, speakToTelegram } from "../lib/voice";

/**
 * Voice out. UNTESTED LIVE: needs SARVAM_API_KEY and TELEGRAM_BOT_TOKEN.
 * It only speaks inside a Telegram conversation (the chat id comes from the
 * channel, never from the model or an env var), so eval runs, which use the
 * HTTP channel, can never call TTS. PAHAT_VOICE=off also forces a dry run.
 */
export default defineTool({
  description:
    "Send the farmer a short voice note (Sarvam text-to-speech → Telegram voice bubble). Write a SPOKEN script, not the text brief: numbers in words, no digits, no ₹ or emoji, plain sentences, under ~80 words, the sell condition last. Always also send the text brief. If the script breaks the rules the tool returns the problems; fix them and call again.",
  inputSchema: z.object({
    script: z.string().min(1),
    lang: z.enum(["mr", "hi"]),
  }),
  async execute({ script: written, lang }, ctx) {
    const script = plainWords(written, lang);
    const check = checkSpokenScript(script);
    if (!check.ok) return { sent: false, error: "script_rejected", problems: check.problems };
    const sarvamKey = process.env.SARVAM_API_KEY;
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const to = isChannel(ctx.channel, telegram) ? ctx.channel.metadata.chatId : null;
    if (process.env.PAHAT_VOICE === "off" || !to || !sarvamKey || !botToken) {
      return {
        sent: false,
        dryRun: true,
        reason: process.env.PAHAT_VOICE === "off" ? "voice disabled" : !to ? "not a Telegram conversation" : "missing SARVAM_API_KEY or TELEGRAM_BOT_TOKEN",
        words: check.words,
        estSeconds: check.estSeconds,
        note: "The text brief still goes out; say nothing about a voice note.",
      };
    }
    const r = await speakToTelegram({ script, lang, chatId: to, sarvamKey, botToken, signal: ctx.abortSignal });
    return { sent: true, ...r, words: check.words, estSeconds: check.estSeconds };
  },
});
