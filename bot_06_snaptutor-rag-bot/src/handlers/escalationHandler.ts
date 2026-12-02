import type { Bot } from "grammy";
import { config } from "../config.js";
import type { SnapTutorContext } from "./chatHandler.js";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatHistory(history: { role: string; content: string }[]): string {
  if (history.length === 0) {
    return "<i>(история пуста)</i>";
  }
  return history
    .map((m) => {
      const who = m.role === "user" ? "Ученик" : "SnapTutor";
      return `<b>${escapeHtml(who)}:</b> ${escapeHtml(m.content)}`;
    })
    .join("\n\n");
}

export function registerEscalationHandler(bot: Bot<SnapTutorContext>): void {
  bot.callbackQuery("escalation:call_human", async (ctx) => {
    await ctx.answerCallbackQuery();

    const from = ctx.from;
    const name = [from?.first_name, from?.last_name]
      .filter(Boolean)
      .join(" ")
      .trim() || "Без имени";
    const username = from?.username ? `@${from.username}` : "—";
    const userId = from?.id ?? "—";
    const when = new Date().toLocaleString("ru-RU", {
      timeZone: "Asia/Almaty",
      dateStyle: "short",
      timeStyle: "medium",
    });

    const problem = ctx.session.lastProblemSummary
      ? escapeHtml(ctx.session.lastProblemSummary)
      : "<i>(нет)</i>";

    const card = [
      "<b>📩 SnapTutor — запрос живого преподавателя / менеджера</b>",
      "",
      `<b>Имя:</b> ${escapeHtml(name)}`,
      `<b>Username:</b> ${escapeHtml(username)}`,
      `<b>ID:</b> <code>${escapeHtml(String(userId))}</code>`,
      `<b>Время:</b> ${escapeHtml(when)}`,
      `<b>Краткое условие задачи:</b> ${problem}`,
      "",
      "<b>Контекст диалога (до 4 сообщений):</b>",
      formatHistory(ctx.session.history),
    ].join("\n");

    try {
      await ctx.api.sendMessage(config.ADMIN_CHAT_ID, card, {
        parse_mode: "HTML",
      });
    } catch (err) {
      console.error("[escalation] Failed to notify admin:", err);
      await ctx.reply(
        "Не удалось передать запрос менеджеру прямо сейчас. Попробуйте ещё раз чуть позже.",
      );
      return;
    }

    try {
      await ctx.editMessageReplyMarkup({ reply_markup: { inline_keyboard: [] } });
    } catch {
      // сообщение могло быть без разметки / уже изменено
    }

    await ctx.reply(
      "✅ Запрос передан живому преподавателю / менеджеру. Специалист изучит ваш диалог и свяжется с вами в ближайшее время.",
    );
  });
}
