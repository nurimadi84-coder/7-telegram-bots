import type { Bot, Context, SessionFlavor } from "grammy";
import { callHumanKeyboard } from "../keyboards/inline.js";
import { downloadPhotoAsBase64 } from "../services/telegramPhoto.js";
import { generateTutorReply } from "../services/tutorService.js";
import {
  clearSession,
  type SessionData,
} from "../types/session.js";

export type SnapTutorContext = Context & SessionFlavor<SessionData>;

/** Защита от параллельных запросов одного пользователя. */
const processingUsers = new Set<number>();

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function withTyping(
  ctx: SnapTutorContext,
  work: () => Promise<void>,
): Promise<void> {
  const userId = ctx.from?.id;
  if (userId === undefined) return;

  if (processingUsers.has(userId)) {
    await ctx.reply(
      "⏳ Уже обрабатываю ваш предыдущий запрос. Подождите пару секунд…",
    );
    return;
  }

  processingUsers.add(userId);
  const typingTimer = setInterval(() => {
    void ctx.replyWithChatAction("typing").catch(() => undefined);
  }, 4000);

  try {
    await ctx.replyWithChatAction("typing");
    await work();
  } finally {
    clearInterval(typingTimer);
    processingUsers.delete(userId);
  }
}

export function registerChatHandlers(bot: Bot<SnapTutorContext>): void {
  bot.command("start", async (ctx) => {
    clearSession(ctx.session);
    await ctx.reply(
      [
        "👋 Привет! Я <b>SnapTutor</b> — карманный ИИ-репетитор.",
        "",
        "Пришлите <b>фото задачи</b> или текстовый вопрос — определю тему, подскажу первый шаг и задам наводящий вопрос. Готовый ответ сразу не выдаю: учимся решать вместе.",
        "",
        "Команды: /clear или /reset — очистить память диалога.",
        "Если нужна помощь человека — кнопка «👤 Позвать человека» под ответами.",
      ].join("\n"),
      {
        parse_mode: "HTML",
        reply_markup: callHumanKeyboard,
      },
    );
  });

  const clearDialog = async (ctx: SnapTutorContext): Promise<void> => {
    clearSession(ctx.session);
    await ctx.reply("🧹 Память диалога очищена. Можно начать новую задачу.", {
      reply_markup: callHumanKeyboard,
    });
  };

  bot.command("clear", clearDialog);
  bot.command("reset", clearDialog);

  bot.on("message:photo", async (ctx) => {
    await withTyping(ctx, async () => {
      try {
        const photo = await downloadPhotoAsBase64(ctx);
        const caption = ctx.message.caption?.trim() ?? "";
        const result = await generateTutorReply({
          session: ctx.session,
          userText: caption,
          imageDataUrl: photo.dataUrl,
        });

        await ctx.reply(escapeHtml(result.reply), {
          parse_mode: "HTML",
          reply_markup: callHumanKeyboard,
        });
      } catch (err) {
        console.error("[chat] photo handler error:", err);
        await ctx.reply(
          "Не удалось разобрать фото. Попробуйте ещё раз или опишите условие текстом. Если проблема повторяется — нажмите «👤 Позвать человека».",
          { reply_markup: callHumanKeyboard },
        );
      }
    });
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (!text || text.startsWith("/")) return;

    await withTyping(ctx, async () => {
      try {
        const result = await generateTutorReply({
          session: ctx.session,
          userText: text,
        });

        await ctx.reply(escapeHtml(result.reply), {
          parse_mode: "HTML",
          reply_markup: callHumanKeyboard,
        });
      } catch (err) {
        console.error("[chat] text handler error:", err);
        await ctx.reply(
          "Произошла ошибка при генерации ответа. Попробуйте ещё раз или нажмите «👤 Позвать человека».",
          { reply_markup: callHumanKeyboard },
        );
      }
    });
  });
}
