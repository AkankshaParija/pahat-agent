import { defineSchedule } from "eve/schedules";
import telegram from "../channels/telegram";
import { scheduleTarget } from "../lib/schedule-config";

/**
 * 19:00: close the loop. Tomorrow's weather → pump decision for tomorrow, and
 * "what rate did you get today?" so the scorecard can admit misses.
 */
export default defineSchedule({
  cron: "0 19 * * *",
  timezone: "Asia/Kolkata",
  async run({ to, waitUntil, appAuth }) {
    const t = scheduleTarget();
    if (!t) {
      console.warn("[evening-check] skipped: set PAHAT_TELEGRAM_CHAT_ID and TELEGRAM_BOT_TOKEN");
      return;
    }
    waitUntil(
      to(telegram, { chatId: t.chatId }).send(
        `[farmer: ${t.farmer}] [morning: ${t.morning}] (Automatic 19:00 evening check, not a message from the farmer.) ` +
          `In at most 3 short lines in his language: (1) tomorrow's rain/wind from fuse_weather, (2) pump tomorrow: on or off and why (plan_days irrigation), ` +
          `(3) ask what rate he got today, so you can log it. Text only, no voice.`,
        { auth: appAuth },
      ),
    );
  },
});
