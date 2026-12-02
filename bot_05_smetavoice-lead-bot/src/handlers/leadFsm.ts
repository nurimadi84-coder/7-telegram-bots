import type { Bot, Context } from "grammy";
import {
  leadAskCommentText,
  leadAskNameText,
  leadAskPhoneText,
  leadCommentInvalidText,
  leadNameInvalidText,
  leadPhoneInvalidText,
  leadSuccessText,
} from "../data/content.js";
import {
  REMOVE_KEYBOARD,
  backToMenuKeyboard,
  phoneRequestKeyboard,
} from "../keyboards/menus.js";
import {
  editOrReply,
  escapeHtml,
  safeAnswerCallbackQuery,
  safeReply,
} from "../lib/telegram.js";
import { sendLeadToAdmin } from "../services/notifier.js";
import { createInitialSession, type SessionData } from "../types/session.js";

type BotContext = Context & { session: SessionData };

const PHONE_PATTERN = /^[\d\s+\-()]{10,20}$/;

function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!PHONE_PATTERN.test(trimmed)) {
    return null;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) {
    return null;
  }

  return trimmed;
}

async function acceptPhoneAndAskComment(
  ctx: BotContext,
  phone: string,
): Promise<void> {
  ctx.session.lead.phone = phone;
  ctx.session.step = "awaiting_comment";

  await safeReply(ctx, "Номер принят.", {
    reply_markup: REMOVE_KEYBOARD,
  });

  await safeReply(ctx, leadAskCommentText, {
    parse_mode: "HTML",
    reply_markup: backToMenuKeyboard(),
  });
}

export function registerLeadFsmHandlers(bot: Bot<BotContext>): void {
  bot.callbackQuery("lead:start", async (ctx) => {
    await safeAnswerCallbackQuery(ctx);

    ctx.session.step = "awaiting_name";
    ctx.session.lead = {};

    await editOrReply(ctx, leadAskNameText, {
      parse_mode: "HTML",
      reply_markup: backToMenuKeyboard(),
    });
  });

  bot.on("message:text", async (ctx, next) => {
    if (ctx.session.step === "awaiting_name") {
      const name = ctx.message.text.trim();

      if (name.length < 2) {
        await safeReply(ctx, leadNameInvalidText, {
          reply_markup: backToMenuKeyboard(),
        });
        return;
      }

      ctx.session.lead.name = name;
      ctx.session.step = "awaiting_phone";

      await safeReply(ctx, leadAskPhoneText, {
        parse_mode: "HTML",
        reply_markup: phoneRequestKeyboard(),
      });
      return;
    }

    if (ctx.session.step === "awaiting_phone") {
      const phone = normalizePhone(ctx.message.text);

      if (!phone) {
        await safeReply(ctx, leadPhoneInvalidText, {
          reply_markup: phoneRequestKeyboard(),
        });
        return;
      }

      await acceptPhoneAndAskComment(ctx, phone);
      return;
    }

    if (ctx.session.step === "awaiting_comment") {
      const comment = ctx.message.text.trim();

      if (comment.length < 1) {
        await safeReply(ctx, leadCommentInvalidText, {
          reply_markup: backToMenuKeyboard(),
        });
        return;
      }

      ctx.session.lead.comment = comment;

      const name = ctx.session.lead.name ?? "";
      const phone = ctx.session.lead.phone ?? "";
      const delivered = await sendLeadToAdmin(ctx);

      ctx.session = createInitialSession();

      if (delivered) {
        await safeReply(ctx, leadSuccessText(escapeHtml(name), escapeHtml(phone)), {
          parse_mode: "HTML",
          reply_markup: backToMenuKeyboard(),
        });
      } else {
        await safeReply(
          ctx,
          `✅ Спасибо, <b>${escapeHtml(name)}</b>! Заявка сохранена.\n` +
            `Менеджеру не удалось доставить карточку автоматически — напишите нам в этот чат или повторите заявку чуть позже.`,
          {
            parse_mode: "HTML",
            reply_markup: backToMenuKeyboard(),
          },
        );
      }
      return;
    }

    await next();
  });

  bot.on("message:contact", async (ctx, next) => {
    if (ctx.session.step !== "awaiting_phone") {
      await next();
      return;
    }

    const phone = ctx.message.contact.phone_number?.trim();

    if (!phone) {
      await safeReply(ctx, leadPhoneInvalidText, {
        reply_markup: phoneRequestKeyboard(),
      });
      return;
    }

    await acceptPhoneAndAskComment(ctx, phone);
  });

  bot.on("message", async (ctx, next) => {
    if (ctx.session.step === "awaiting_name") {
      await safeReply(ctx, leadNameInvalidText, {
        reply_markup: backToMenuKeyboard(),
      });
      return;
    }

    if (ctx.session.step === "awaiting_comment") {
      await safeReply(ctx, leadCommentInvalidText, {
        reply_markup: backToMenuKeyboard(),
      });
      return;
    }

    if (ctx.session.step === "awaiting_phone") {
      await safeReply(ctx, leadPhoneInvalidText, {
        reply_markup: phoneRequestKeyboard(),
      });
      return;
    }

    await next();
  });
}
