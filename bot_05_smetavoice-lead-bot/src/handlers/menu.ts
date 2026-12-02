import path from "node:path";
import { fileURLToPath } from "node:url";
import { InputFile, type Bot, type Context } from "grammy";
import {
  aboutText,
  pricesText,
  servicesText,
  welcomeText,
} from "../data/content.js";
import {
  BACK_TO_MENU_TEXT,
  REMOVE_KEYBOARD,
  backToMenuKeyboard,
  mainMenuKeyboard,
} from "../keyboards/menus.js";
import {
  editOrReply,
  removeReplyKeyboardIfNeeded,
  safeAnswerCallbackQuery,
  safeReply,
  safeReplyWithPhoto,
} from "../lib/telegram.js";
import { createInitialSession, type SessionData } from "../types/session.js";

type BotContext = Context & { session: SessionData };

const WELCOME_IMAGE_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../assets/smetavoice-welcome.jpg",
);

async function sendWelcomeWithMenu(ctx: BotContext): Promise<void> {
  await safeReplyWithPhoto(ctx, new InputFile(WELCOME_IMAGE_PATH), {
    caption: welcomeText,
    parse_mode: "HTML",
    reply_markup: mainMenuKeyboard(),
  });
}

export function registerMenuHandlers(bot: Bot<BotContext>): void {
  bot.command("start", async (ctx) => {
    ctx.session = createInitialSession();

    await safeReply(ctx, "Меню обновлено.", {
      reply_markup: REMOVE_KEYBOARD,
    });

    await sendWelcomeWithMenu(ctx);
  });

  bot.callbackQuery("menu:services", async (ctx) => {
    await safeAnswerCallbackQuery(ctx);
    await editOrReply(ctx, servicesText, {
      parse_mode: "HTML",
      reply_markup: backToMenuKeyboard(),
    });
  });

  bot.callbackQuery("menu:prices", async (ctx) => {
    await safeAnswerCallbackQuery(ctx);
    await editOrReply(ctx, pricesText, {
      parse_mode: "HTML",
      reply_markup: backToMenuKeyboard(),
    });
  });

  bot.callbackQuery("menu:about", async (ctx) => {
    await safeAnswerCallbackQuery(ctx);
    await editOrReply(ctx, aboutText, {
      parse_mode: "HTML",
      reply_markup: backToMenuKeyboard(),
    });
  });

  bot.callbackQuery("menu:main", async (ctx) => {
    await safeAnswerCallbackQuery(ctx);

    const previousStep = ctx.session.step;
    ctx.session = createInitialSession();

    await removeReplyKeyboardIfNeeded(ctx, previousStep);

    await editOrReply(ctx, welcomeText, {
      parse_mode: "HTML",
      reply_markup: mainMenuKeyboard(),
    });
  });

  bot.hears(BACK_TO_MENU_TEXT, async (ctx) => {
    ctx.session = createInitialSession();

    await safeReply(ctx, "Возвращаю в главное меню…", {
      reply_markup: REMOVE_KEYBOARD,
    });

    await sendWelcomeWithMenu(ctx);
  });
}
