import { Bot, session } from "grammy";
import { config } from "./config.js";
import {
  registerChatHandlers,
  type SafeDealContext,
} from "./handlers/chatHandler.js";
import { createInitialSession } from "./types/sales.js";

async function main(): Promise<void> {
  const bot = new Bot<SafeDealContext>(config.BOT_TOKEN);

  bot.use(
    session({
      initial: createInitialSession,
    }),
  );

  registerChatHandlers(bot);

  bot.catch(async (err) => {
    const ctx = err.ctx;
    console.error(
      `[SafeDeal] Error while handling update ${ctx.update.update_id}:`,
      err.error,
    );
    try {
      if (ctx.callbackQuery) {
        await ctx.answerCallbackQuery({
          text: "Произошла ошибка, попробуйте /start",
          show_alert: true,
        });
      } else if (ctx.chat) {
        await ctx.api.sendMessage(
          ctx.chat.id,
          "⚠️ Произошла ошибка. Попробуйте ещё раз или нажмите /start.\n\nКакой вопрос по проверке договора зададим заново?",
        );
      }
    } catch (notifyErr) {
      console.error("[SafeDeal] Failed to notify user:", notifyErr);
    }
  });

  console.log("[SafeDeal] Starting polling…");
  await bot.start({
    onStart: (info) => {
      console.log(`[SafeDeal] @${info.username} is running.`);
    },
  });
}

main().catch((err) => {
  console.error("[SafeDeal] Fatal startup error:", err);
  process.exit(1);
});
