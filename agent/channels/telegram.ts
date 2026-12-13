import { defaultTelegramAuth, telegramChannel, type TelegramMessage } from "eve/channels/telegram";

/**
 * Telegram: the farmer's channel.
 *
 * Credentials come from env var NAMES (values live in .env.local / the host):
 *   TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET_TOKEN
 * Optional:
 *   TELEGRAM_BOT_USERNAME          (without @; needed only for group mentions)
 *   PAHAT_TELEGRAM_ALLOWED_USER_IDS comma-separated Telegram user ids; when set,
 *                                  everyone else is ignored (a public bot costs money)
 *   PAHAT_FARMER, PAHAT_MORNING    which profile and which morning this bot serves
 *
 * eve's Telegram channel only turns photos and documents into attachments; a
 * voice note arrives with no text and no attachment. So onMessage looks at the
 * raw update and passes the voice file id as a context line, and the agent calls
 * transcribe_voice with it. UNTESTED against a live bot.
 */

export interface VoiceRef {
  fileId: string;
  durationS: number | null;
  mimeType: string | null;
}

export function voiceRef(raw: Record<string, unknown>): VoiceRef | null {
  const v = (raw.voice ?? raw.audio) as Record<string, unknown> | undefined;
  if (!v || typeof v !== "object" || typeof v.file_id !== "string") return null;
  return {
    fileId: v.file_id,
    durationS: typeof v.duration === "number" ? v.duration : null,
    mimeType: typeof v.mime_type === "string" ? v.mime_type : null,
  };
}

export function allowedUser(fromId: string | undefined, allowList = process.env.PAHAT_TELEGRAM_ALLOWED_USER_IDS): boolean {
  if (!allowList?.trim()) return true;
  const ids = allowList.split(",").map((s) => s.trim()).filter(Boolean);
  return fromId != null && ids.includes(fromId);
}

function addressed(message: TelegramMessage, botUsername: string | undefined): boolean {
  if (message.chat.type === "private") return true;
  if (message.replyToMessage?.from?.isBot) return true;
  const text = message.text || message.caption;
  return botUsername != null && text.toLowerCase().includes(`@${botUsername.toLowerCase()}`);
}

export default telegramChannel({
  botUsername: process.env.TELEGRAM_BOT_USERNAME || undefined,
  async onMessage(ctx, message) {
    if (message.from?.isBot || message.chat.type === "channel") return null;
    if (!allowedUser(message.from?.id)) return null;
    const voice = voiceRef(message.raw);
    const hasContent = (message.text || message.caption).trim().length > 0 || message.attachments.length > 0 || voice != null;
    if (!hasContent || !addressed(message, ctx.telegram.botUsername)) return null;

    await ctx.telegram.startTyping(voice ? "record_voice" : "typing");
    const context = [`[farmer: ${process.env.PAHAT_FARMER ?? "ramesh"}] [morning: ${process.env.PAHAT_MORNING ?? "live"}]`];
    if (voice) {
      context.push(
        `[voice note] telegram_file_id=${voice.fileId}` +
          (voice.durationS != null ? ` duration=${voice.durationS}s` : "") +
          ". He spoke instead of typing: call transcribe_voice with this telegram_file_id, answer the words, and reply by voice too (send_voice_reply) as well as text.",
      );
    }
    return { auth: defaultTelegramAuth(message), context };
  },
});
