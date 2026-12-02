import type { Context } from "grammy";
import { config } from "../config.js";
import { escapeHtml, withTelegramRetry } from "../lib/telegram.js";
import type { SessionData } from "../types/session.js";

type BotContext = Context & { session: SessionData };

function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Yekaterinburg",
  }).format(date);
}

/** Returns true when the admin chat received the lead card. */
export async function sendLeadToAdmin(ctx: BotContext): Promise<boolean> {
  const name = ctx.session.lead.name ?? "—";
  const phone = ctx.session.lead.phone ?? "—";
  const comment = ctx.session.lead.comment ?? "—";
  const from = ctx.from;
  const username = from?.username ? `@${from.username}` : "без username";
  const userId = from?.id ?? "unknown";

  const text = [
    "🔥 <b>Новая заявка — SmetaVoice</b>",
    "",
    `👤 <b>Имя:</b> ${escapeHtml(name)}`,
    `📞 <b>Телефон:</b> ${escapeHtml(phone)}`,
    `🛠 <b>Услуга / комментарий:</b> ${escapeHtml(comment)}`,
    `🔗 <b>Telegram:</b> ${escapeHtml(username)} (ID: <code>${userId}</code>)`,
    `🕒 <b>Время:</b> ${formatDateTime(new Date())}`,
  ].join("\n");

  try {
    await withTelegramRetry(
      () =>
        ctx.api.sendMessage(config.TELEGRAM_ADMIN_CHAT_ID, text, {
          parse_mode: "HTML",
        }),
      "sendLeadToAdmin",
    );
    return true;
  } catch (error) {
    console.error("Failed to send lead to admin chat:", error);
    return false;
  }
}
