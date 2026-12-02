import { Bot } from "grammy";
import { config } from "./config.js";
import { registerHandlers, restoreReminders } from "./handlers/voiceHandler.js";

const bot = new Bot(config.BOT_TOKEN);

registerHandlers(bot);

bot.catch((err) => {
  const ctx = err.ctx;
  console.error(
    `[bot.catch] Error while handling update ${ctx.update.update_id}:`,
    err.error,
  );

  const message =
    err.error instanceof Error ? err.error.message : "Неизвестная ошибка";

  void ctx.reply(
    `⚠️ Произошла внутренняя ошибка: ${message}\nПопробуйте ещё раз чуть позже.`,
  ).catch((replyErr) => {
    console.error("[bot.catch] Failed to notify user:", replyErr);
  });
});

async function main(): Promise<void> {
  console.log("BookFlow AI starting…");

  await restoreReminders(bot);
  console.log("Reminders restored from data/schedule.json");

  await bot.start({
    onStart: (info) => {
      console.log(`BookFlow AI @${info.username} is running (polling).`);
    },
  });
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
