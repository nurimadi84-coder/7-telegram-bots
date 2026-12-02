import { Bot, GrammyError, HttpError, session } from "grammy";
import { config } from "./config.js";
import { idleFallbackText } from "./data/content.js";
import { registerLeadFsmHandlers } from "./handlers/leadFsm.js";
import { registerMenuHandlers } from "./handlers/menu.js";
import { notifyUserAboutError, safeReply } from "./lib/telegram.js";
import {
  createInitialSession,
  type SessionData,
} from "./types/session.js";
import type { Context } from "grammy";

type BotContext = Context & { session: SessionData };

const bot = new Bot<BotContext>(config.BOT_TOKEN);

bot.use(
  session({
    initial: createInitialSession,
  }),
);

registerMenuHandlers(bot);
registerLeadFsmHandlers(bot);

bot.on("message", async (ctx) => {
  if (ctx.session.step !== "idle") {
    return;
  }

  if (ctx.message.text?.startsWith("/")) {
    return;
  }

  await safeReply(ctx, idleFallbackText);
});

bot.catch(async (err) => {
  const ctx = err.ctx;
  const error = err.error;

  if (error instanceof GrammyError) {
    console.error("GrammyError:", error.description, {
      method: error.method,
      code: error.error_code,
    });
  } else if (error instanceof HttpError) {
    console.error("HttpError (Telegram unreachable):", error);
  } else {
    console.error("Bot error:", error);
  }

  await notifyUserAboutError(ctx);
});

async function main(): Promise<void> {
  console.log("SmetaVoice lead bot is starting…");
  await bot.start({
    onStart: (info) => {
      console.log(`Bot @${info.username} is running.`);
    },
  });
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
