/** Who the scheduled messages go to. Env var NAMES only; values live in .env.local / the host. */
export function scheduleTarget(): { chatId: string; farmer: string; morning: string } | null {
  const chatId = process.env.PAHAT_TELEGRAM_CHAT_ID;
  if (!chatId || !process.env.TELEGRAM_BOT_TOKEN) return null;
  return {
    chatId,
    farmer: process.env.PAHAT_FARMER ?? "ramesh",
    // In production the schedule uses today's real weather; set PAHAT_MORNING=day1 to demo the problem's data.
    morning: process.env.PAHAT_MORNING ?? "live",
  };
}
