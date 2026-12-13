import { defineTool } from "eve/tools";
import { z } from "zod";
import { LANGUAGE_RULE, spokenLanguage } from "../lib/language";
import { sarvamSTT, telegramDownload } from "../lib/voice";

/**
 * Voice in. UNTESTED LIVE: needs SARVAM_API_KEY (and TELEGRAM_BOT_TOKEN for a
 * Telegram file id). See MORNING.md for the spike test.
 */
export default defineTool({
  description:
    "Turn the farmer's voice note into text (Sarvam speech-to-text, Marathi or Hindi). Use it when the message carries a Telegram voice file id (see the [voice note] context line) or an audio attachment path under /workspace/.eve/attachments/. Then answer the transcript as if he had typed it, and reply by voice with send_voice_reply.",
  inputSchema: z.object({
    telegramFileId: z.string().optional().describe("file_id from the [voice note] context line"),
    attachmentPath: z.string().optional().describe("Sandbox path of an audio attachment"),
    lang: z.enum(["mr", "hi", "auto"]).default("auto"),
  }),
  async execute({ telegramFileId, attachmentPath, lang }, ctx) {
    const apiKey = process.env.SARVAM_API_KEY;
    if (!apiKey) return { error: "voice_unavailable", detail: "SARVAM_API_KEY is not set. Ask him to type the question." };
    let audio: Uint8Array;
    let filename = "voice.ogg";
    if (telegramFileId) {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      if (!token) return { error: "voice_unavailable", detail: "TELEGRAM_BOT_TOKEN is not set." };
      const dl = await telegramDownload({ fileId: telegramFileId, botToken: token, signal: ctx.abortSignal });
      audio = dl.bytes;
      filename = dl.filePath.split("/").pop() ?? filename;
    } else if (attachmentPath) {
      const sandbox = await ctx.getSandbox();
      const bytes = await sandbox.readBinaryFile({ path: attachmentPath, signal: ctx.abortSignal });
      if (!bytes) return { error: "attachment_missing", detail: `No file at ${attachmentPath}.` };
      audio = bytes;
      filename = attachmentPath.split("/").pop() ?? filename;
    } else {
      throw new Error("Give telegramFileId or attachmentPath.");
    }
    const ext = filename.split(".").pop()?.toLowerCase();
    const mediaType = ext === "mp3" ? "audio/mpeg" : ext === "wav" ? "audio/wav" : ext === "m4a" ? "audio/mp4" : "audio/ogg";
    const r = await sarvamSTT({ audio, filename: ext === "oga" ? filename.replace(/\.oga$/, ".ogg") : filename, mediaType, lang, apiKey, signal: ctx.abortSignal });
    if (!r.transcript) return { error: "empty_transcript", detail: "Couldn't hear words. Ask him to send it again or type it." };
    const spoken = spokenLanguage(r.languageCode);
    return {
      transcript: r.transcript,
      languageCode: r.languageCode,
      // Without this the reply drifted to Marathi after a Hindi voice note.
      ...(spoken && { replyRule: `${LANGUAGE_RULE[spoken]} The voice note you send back must be in the same language (lang "${spoken}").` }),
    };
  },
});
