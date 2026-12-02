import type { Bot } from "grammy";
import { config } from "../config.js";
import {
  BTN_CHECK_STATUS,
  BTN_WEEKLY_BALANCE,
  mainMenuKeyboard,
  operationCardKeyboard,
} from "../keyboards/menus.js";
import { escapeHtml, formatMoney } from "../lib/html.js";
import {
  SheetsUnavailableError,
  getOrderStatusByPhone,
  getWeeklyBalanceSummary,
  isSheetsReady,
  normalizePhone,
} from "../services/googleSheets.js";
import { getFallbackLogPath } from "../services/localFallback.js";
import type { OrderRow } from "../types/finance.js";
import type { BotContext } from "./operationHandler.js";

function formatAmount(amount: number): string {
  return formatMoney(amount, config.CURRENCY_SYMBOL);
}

function buildStatusCard(phone: string, orders: OrderRow[]): string {
  const blocks = orders.map((order) => {
    return (
      `🆔 <b>#${escapeHtml(order.id)}</b>\n` +
      `🕒 ${escapeHtml(order.dateTime)}\n` +
      `🛠 ${escapeHtml(order.service)}\n` +
      `💰 ${escapeHtml(formatAmount(order.amount))}\n` +
      `📌 Статус: <i>${escapeHtml(order.status)}</i>`
    );
  });

  return (
    `🔍 <b>Статус по телефону</b> <code>${escapeHtml(phone)}</code>\n\n` +
    `${blocks.join("\n\n")}\n\n` +
    `Найдено записей: <b>${orders.length}</b>`
  );
}

function buildBalanceCard(
  summary: Awaited<ReturnType<typeof getWeeklyBalanceSummary>>,
): string {
  const cashGap =
    summary.net < 0
      ? "\n⚠️ <b>Кассовый минус</b> за последние 7 дней — проверьте расходы."
      : "";

  const categories =
    summary.topCategories.length > 0
      ? "\n\n🏷 <b>Топ категорий:</b>\n" +
        summary.topCategories
          .map(
            (c) =>
              `• ${escapeHtml(c.name)} — <b>${escapeHtml(formatAmount(c.total))}</b>`,
          )
          .join("\n")
      : "";

  return (
    `📊 <b>Баланс CashPulse за 7 дней</b>\n\n` +
    `📈 Поступления: <b>${escapeHtml(formatAmount(summary.income))}</b>\n` +
    `📉 Расходы: <b>${escapeHtml(formatAmount(-summary.expense))}</b>\n` +
    `💵 Чистая прибыль: <b>${escapeHtml(formatAmount(summary.net))}</b>` +
    cashGap +
    `\n\n🔢 Операций в выборке: <b>${summary.operationsCount}</b>` +
    categories
  );
}

async function askForPhone(ctx: BotContext): Promise<void> {
  ctx.session.step = "awaiting_phone";
  if (!isSheetsReady()) {
    await ctx.reply(
      "⚠️ Google Таблица сейчас недоступна — поиск статуса из Sheets временно не работает.\n" +
        `Локальный лог: <code>${escapeHtml(getFallbackLogPath())}</code>\n` +
        "Можете всё равно ввести номер — сообщу, если таблица офлайн.",
      { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
    );
  }
  await ctx.reply(
    "Введите номер телефона клиента (в любом формате, например +7 701 555 44 33), чтобы проверить статус в таблице:",
    { reply_markup: mainMenuKeyboard() },
  );
}

async function sendWeeklyBalance(ctx: BotContext): Promise<void> {
  ctx.session.step = "idle";
  await ctx.replyWithChatAction("typing");

  try {
    const summary = await getWeeklyBalanceSummary();
    await ctx.reply(buildBalanceCard(summary), {
      parse_mode: "HTML",
      reply_markup: operationCardKeyboard(),
    });
  } catch (err) {
    console.error("[balance] Failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    const offline =
      err instanceof SheetsUnavailableError || !isSheetsReady()
        ? `\nЛокальный лог заявок: <code>${escapeHtml(getFallbackLogPath())}</code>`
        : "";
    await ctx.reply(
      `⚠️ Не удалось прочитать баланс из Google Таблицы.\n${escapeHtml(message)}${offline}`,
      { parse_mode: "HTML" },
    );
  }
}

async function handlePhoneLookup(
  ctx: BotContext,
  phoneRaw: string,
): Promise<void> {
  const normalized = normalizePhone(phoneRaw);

  if (normalized.length < 7) {
    await ctx.reply(
      "Не похоже на номер телефона. Введите ещё раз (минимум 7 цифр) или нажмите /start.",
    );
    return;
  }

  await ctx.replyWithChatAction("typing");

  try {
    const orders = await getOrderStatusByPhone(phoneRaw);

    if (orders.length === 0) {
      await ctx.reply(
        `По номеру <code>${escapeHtml(phoneRaw)}</code> заявок в таблице не найдено.\n\n` +
          `Введите другой номер или нажмите /start.`,
        { parse_mode: "HTML", reply_markup: mainMenuKeyboard() },
      );
      return;
    }

    ctx.session.step = "idle";
    await ctx.reply(buildStatusCard(phoneRaw, orders), {
      parse_mode: "HTML",
      reply_markup: operationCardKeyboard(),
    });
  } catch (err) {
    console.error("[status] Failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    await ctx.reply(
      `⚠️ Не удалось проверить статус в Google Таблице.\n${escapeHtml(message)}`,
      { parse_mode: "HTML" },
    );
  }
}

export function registerQueryHandlers(bot: Bot<BotContext>): void {
  bot.command("start", async (ctx) => {
    ctx.session.step = "idle";
    const name = escapeHtml(ctx.from?.first_name ?? "друг");

    await ctx.reply(
      `👋 Привет, ${name}!\n\n` +
        `Я <b>CashPulse</b> — голосовой учёт финансов для микробизнеса.\n\n` +
        `Отправьте голосовое или текст, например:\n` +
        `<i>«Пришла предоплата 45 000 за заказ от +7 701 555 44 33, минус 12 000 на материалы»</i>\n\n` +
        `Я разберу операции, запишу их в Google Таблицу и покажу карточку с ID.`,
      {
        parse_mode: "HTML",
        reply_markup: mainMenuKeyboard(),
      },
    );
  });

  bot.command("balance", async (ctx) => {
    await sendWeeklyBalance(ctx);
  });

  bot.hears(BTN_WEEKLY_BALANCE, async (ctx) => {
    await sendWeeklyBalance(ctx);
  });

  bot.hears(BTN_CHECK_STATUS, async (ctx) => {
    await askForPhone(ctx);
  });

  bot.hears(/^баланс$/i, async (ctx) => {
    await sendWeeklyBalance(ctx);
  });

  bot.callbackQuery("action:weekly_balance", async (ctx) => {
    try {
      await ctx.answerCallbackQuery();
    } catch {
      // ignore stale callback
    }
    await sendWeeklyBalance(ctx);
  });

  bot.callbackQuery("action:check_status", async (ctx) => {
    try {
      await ctx.answerCallbackQuery();
    } catch {
      // ignore stale callback
    }
    await askForPhone(ctx);
  });

  bot.on("message:text", async (ctx, next) => {
    if (ctx.session.step !== "awaiting_phone") {
      await next();
      return;
    }

    const text = ctx.message.text.trim();

    if (
      text.startsWith("/") ||
      text === BTN_WEEKLY_BALANCE ||
      text === BTN_CHECK_STATUS ||
      /^баланс$/i.test(text)
    ) {
      await next();
      return;
    }

    await handlePhoneLookup(ctx, text);
  });
}
