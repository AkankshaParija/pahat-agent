import { defineSchedule } from "eve/schedules";
import telegram from "../channels/telegram";
import { scheduleTarget } from "../lib/schedule-config";

/**
 * "A straight answer at six in the morning" means it arrives before he asks:
 * 05:45 India time, every day, to the farmer's Telegram chat, as text + voice.
 */
export default defineSchedule({
  cron: "45 5 * * *",
  timezone: "Asia/Kolkata",
  async run({ to, waitUntil, appAuth }) {
    const t = scheduleTarget();
    if (!t) {
      console.warn("[morning-brief] skipped: set PAHAT_TELEGRAM_CHAT_ID and TELEGRAM_BOT_TOKEN");
      return;
    }
    waitUntil(
      to(telegram, { chatId: t.chatId }).send(
        `[farmer: ${t.farmer}] [morning: ${t.morning}] (Automatic 05:45 schedule, not a message from the farmer.) ` +
          `Send today's morning brief now, before he asks. Call plan_days, check any forwards with the rumour-checker, pass the brief through format_brief, ` +
          `reply with the approved text, then call send_voice_reply with the spoken script.`,
        { auth: appAuth },
      ),
    );
  },
});
