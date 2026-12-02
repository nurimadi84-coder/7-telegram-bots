import { Bot, GrammyError, HttpError, session } from "grammy";
import { config } from "./config.js";
import {
  registerOperationHandlers,
  type BotContext,
} from "./handlers/operationHandler.js";
import { registerQueryHandlers } from "./handlers/queryHandler.js";
import { isSheetsReady, verifySheetsAccess } from "./services/googleSheets.js";
import { logApiCall } from "./services/localFallback.js";
import { createInitialSession } from "./types/finance.js";

const bot = new Bot<BotContext>(config.BOT_TOKEN);

bot.use(
  session({
    initial: createInitialSession,
  }),
);

registerQueryHandlers(bot);
registerOperationHandlers(bot);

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

  try {
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({
        text: "Произошла ошибка, попробуйте /start",
        show_alert: true,
      });
    } else if (ctx.chat) {
      await ctx.api.sendMessage(
        ctx.chat.id,
        "⚠️ Произошла ошибка. Попробуйте ещё раз или нажмите /start.",
      );
    }
  } catch (notifyError) {
    console.error("Failed to notify user about error:", notifyError);
  }
});

async function main(): Promise<void> {
  console.log("CashPulse Sheets bot is starting…");

  try {
    await verifySheetsAccess();
    console.log(
      `Google Sheets OK: spreadsheet ${config.GOOGLE_SPREADSHEET_ID}, sheet «${config.GOOGLE_SHEET_NAME}»`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      "[degraded] Google Sheets недоступен — бот продолжит работу, заявки уйдут в data/sheets-fallback.jsonl.\n" +
        message,
    );
    await logApiCall({
      method: "startup",
      ok: false,
      detail: "degraded_mode",
      error: message,
    });
  }

  console.log(
    `Sheets mode: ${isSheetsReady() ? "ONLINE" : "DEGRADED (local fallback)"}`,
  );

  await bot.start({
    onStart: (info) => {
      console.log(`Bot @${info.username} is running (polling).`);
    },
  });
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
