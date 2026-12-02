import { Bot, session } from "grammy";
import { config } from "./config.js";
import {
  registerChatHandlers,
  type SnapTutorContext,
} from "./handlers/chatHandler.js";
import { registerEscalationHandler } from "./handlers/escalationHandler.js";
import { getIndexSize, initRagIndex } from "./rag/retriever.js";
import { createInitialSession } from "./types/session.js";

async function main(): Promise<void> {
  console.log("[SnapTutor] Building RAG index…");
  await initRagIndex();
  console.log(`[SnapTutor] RAG ready (${getIndexSize()} chunks).`);

  const bot = new Bot<SnapTutorContext>(config.BOT_TOKEN);

  bot.use(
    session({
      initial: createInitialSession,
    }),
  );

  registerChatHandlers(bot);
  registerEscalationHandler(bot);

  bot.catch(async (err) => {
    const ctx = err.ctx;
    console.error(
      `[SnapTutor] Error while handling update ${ctx.update.update_id}:`,
      err.error,
    );
    try {
      if (ctx.callbackQuery) {
        await ctx.answerCallbackQuery({
          text: "Произошла ошибка, попробуйте ещё раз",
          show_alert: true,
        });
      } else if (ctx.chat) {
        await ctx.api.sendMessage(
          ctx.chat.id,
          "⚠️ Произошла ошибка. Попробуйте ещё раз или нажмите /start.",
        );
      }
    } catch (notifyErr) {
      console.error("[SnapTutor] Failed to notify user:", notifyErr);
    }
  });

  console.log("[SnapTutor] Starting polling…");
  await bot.start({
    onStart: (info) => {
      console.log(`[SnapTutor] @${info.username} is running.`);
    },
  });
}

main().catch((err) => {
  console.error("[SnapTutor] Fatal startup error:", err);
  process.exit(1);
});
