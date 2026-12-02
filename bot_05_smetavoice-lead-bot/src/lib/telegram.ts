import { GrammyError, HttpError, type Context } from "grammy";
import { REMOVE_KEYBOARD, backToMenuKeyboard } from "../keyboards/menus.js";
import type { SessionData } from "../types/session.js";

export type BotContext = Context & { session: SessionData };

type ReplyExtra = Parameters<BotContext["reply"]>[1];
type PhotoExtra = Parameters<BotContext["replyWithPhoto"]>[1];
type EditExtra = Parameters<BotContext["editMessageText"]>[1];

export const SEND_ERROR_TEXT =
  "⚠️ Не удалось отправить сообщение из‑за сбоя связи с Telegram.\n" +
  "Попробуйте ещё раз или нажмите /start.";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableTelegramError(error: unknown): boolean {
  if (error instanceof HttpError) {
    return true;
  }

  if (error instanceof GrammyError) {
    const code = error.error_code;
    return code === 429 || code >= 500;
  }

  return false;
}

/** Run a Telegram API call once; on transient errors retry once after a short delay. */
export async function withTelegramRetry<T>(
  action: () => Promise<T>,
  label: string,
): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (!isRetryableTelegramError(error)) {
      throw error;
    }

    const retryAfter =
      error instanceof GrammyError && typeof error.parameters?.retry_after === "number"
        ? error.parameters.retry_after * 1000
        : 400;

    console.warn(`[telegram] ${label} failed, retrying in ${retryAfter}ms:`, error);
    await sleep(retryAfter);
    return await action();
  }
}

export async function safeAnswerCallbackQuery(
  ctx: BotContext,
  text?: string,
): Promise<void> {
  try {
    await ctx.answerCallbackQuery(text ? { text } : undefined);
  } catch (error) {
    console.warn("answerCallbackQuery failed:", error);
  }
}

/**
 * Safe reply: one automatic retry on transient Telegram errors.
 * On total failure — tries a short plain-text fallback; never throws.
 */
export async function safeReply(
  ctx: BotContext,
  text: string,
  extra?: ReplyExtra,
): Promise<boolean> {
  try {
    await withTelegramRetry(() => ctx.reply(text, extra), "reply");
    return true;
  } catch (error) {
    console.error("safeReply failed:", error);

    try {
      await ctx.reply(SEND_ERROR_TEXT, {
        reply_markup: backToMenuKeyboard(),
      });
    } catch (fallbackError) {
      console.error("safeReply fallback also failed:", fallbackError);
    }

    return false;
  }
}

export async function safeReplyWithPhoto(
  ctx: BotContext,
  photo: Parameters<BotContext["replyWithPhoto"]>[0],
  extra?: PhotoExtra,
): Promise<boolean> {
  try {
    await withTelegramRetry(() => ctx.replyWithPhoto(photo, extra), "replyWithPhoto");
    return true;
  } catch (error) {
    console.error("safeReplyWithPhoto failed, falling back to text:", error);

    const caption =
      typeof extra?.caption === "string" && extra.caption.length > 0
        ? extra.caption
        : SEND_ERROR_TEXT;

    return safeReply(ctx, caption, {
      parse_mode: extra?.parse_mode,
      reply_markup: extra?.reply_markup,
    });
  }
}

/** Edit callback message; if Telegram rejects the edit, send a fresh reply. */
export async function editOrReply(
  ctx: BotContext,
  text: string,
  extra?: EditExtra,
): Promise<boolean> {
  try {
    await withTelegramRetry(() => ctx.editMessageText(text, extra), "editMessageText");
    return true;
  } catch (error) {
    if (
      error instanceof GrammyError &&
      error.description.includes("message is not modified")
    ) {
      return true;
    }

    console.error("editMessageText failed, falling back to reply:", error);
    return safeReply(ctx, text, extra as ReplyExtra);
  }
}

/** Hide ReplyKeyboard when leaving the phone step (e.g. via old inline «назад»). */
export async function removeReplyKeyboardIfNeeded(
  ctx: BotContext,
  previousStep: SessionData["step"],
): Promise<void> {
  if (previousStep !== "awaiting_phone") {
    return;
  }

  await safeReply(ctx, "Клавиатура скрыта.", {
    reply_markup: REMOVE_KEYBOARD,
  });
}

/** Best-effort user notice from bot.catch — never throws. */
export async function notifyUserAboutError(ctx: Context): Promise<void> {
  try {
    if (ctx.callbackQuery) {
      await ctx.answerCallbackQuery({
        text: "Произошла ошибка, попробуйте /start",
        show_alert: true,
      });
      return;
    }

    if (ctx.chat) {
      await ctx.api.sendMessage(ctx.chat.id, SEND_ERROR_TEXT);
    }
  } catch (error) {
    console.error("notifyUserAboutError failed:", error);
  }
}
