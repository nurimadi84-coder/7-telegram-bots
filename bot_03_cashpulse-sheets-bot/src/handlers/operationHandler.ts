import type { Bot, Context } from "grammy";
import { config } from "../config.js";
import {
  BTN_CHECK_STATUS,
  BTN_WEEKLY_BALANCE,
  operationCardKeyboard,
} from "../keyboards/menus.js";
import { escapeHtml, formatMoney } from "../lib/html.js";
import {
  ParseError,
  TranscriptionError,
  parseVoiceOrText,
} from "../services/financeParser.js";
import {
  SheetsUnavailableError,
  appendOrdersToSheet,
  formatDateTime,
  generateOrderId,
  isSheetsReady,
  normalizePhone,
} from "../services/googleSheets.js";
import {
  getFallbackLogPath,
  saveOrdersFallback,
} from "../services/localFallback.js";
import {
  MAX_VOICE_DURATION_SEC,
  MAX_VOICE_FILE_SIZE,
  downloadTelegramVoice,
} from "../services/telegramVoice.js";
import type { OrderRow, SessionData } from "../types/finance.js";

export type BotContext = Context & { session: SessionData };

const processingUsers = new Set<number>();

function formatAmount(amount: number): string {
  return formatMoney(amount, config.CURRENCY_SYMBOL);
}

function buildConfirmationCard(orders: OrderRow[]): string {
  const blocks = orders.map((order) => {
    const isIncome = order.amount >= 0;
    const amountLine = isIncome
      ? `💰 Сумма: <b>${escapeHtml(formatAmount(order.amount))}</b>`
      : `💸 Сумма: <b>${escapeHtml(formatAmount(order.amount))}</b>`;

    const phoneLine =
      order.phone && order.phone !== "—"
        ? `\n📞 Телефон: <code>${escapeHtml(order.phone)}</code>`
        : "";

    return (
      `🆔 <b>#${escapeHtml(order.id)}</b> | ${escapeHtml(order.service)}\n` +
      `${amountLine}` +
      phoneLine +
      `\n📌 Статус: <i>${escapeHtml(order.status)}</i>`
    );
  });

  const stamp = orders[0]?.dateTime ?? formatDateTime();

  return (
    `✅ <b>Записано в Google Таблицу — CashPulse</b>\n\n` +
    `${blocks.join("\n\n")}\n\n` +
    `🕒 <i>${escapeHtml(stamp)} • Синхронизировано с Google Sheets</i>`
  );
}

async function notifyAdmin(
  ctx: BotContext,
  orders: OrderRow[],
  transcript: string,
): Promise<void> {
  if (!Number.isFinite(config.ADMIN_CHAT_ID) || config.ADMIN_CHAT_ID === 123456789) {
    return;
  }

  const user = ctx.from;
  const lines = orders
    .map(
      (o) =>
        `• <b>#${escapeHtml(o.id)}</b> ${escapeHtml(o.service)} — ` +
        `<b>${escapeHtml(formatAmount(o.amount))}</b>`,
    )
    .join("\n");

  const text =
    `📥 <b>Новые операции CashPulse</b>\n` +
    `👤 ${escapeHtml(user?.first_name ?? "—")}` +
    `${user?.username ? ` (@${escapeHtml(user.username)})` : ""}\n\n` +
    `${lines}\n\n` +
    `<i>«${escapeHtml(transcript)}»</i>`;

  try {
    await ctx.api.sendMessage(config.ADMIN_CHAT_ID, text, {
      parse_mode: "HTML",
    });
  } catch (err) {
    console.error("[admin] Failed to notify:", err);
  }
}

async function processFinanceInput(
  ctx: BotContext,
  input: { text?: string; voiceBuffer?: Buffer; voiceFilename?: string },
): Promise<void> {
  const userId = ctx.from?.id;
  if (!userId) {
    return;
  }

  if (processingUsers.has(userId)) {
    await ctx.reply("⏳ Подождите, ещё обрабатываю предыдущее сообщение.");
    return;
  }

  processingUsers.add(userId);
  ctx.session.step = "idle";

  try {
    await ctx.replyWithChatAction("typing");

    if (input.voiceBuffer) {
      await ctx.reply("🎙 Слушаю голосовое, расшифровываю через Whisper…");
      await ctx.replyWithChatAction("typing");
    }

    const { transcript, operations } = await parseVoiceOrText(input);

    if (input.voiceBuffer && transcript) {
      await ctx.reply(
        `🗣 <b>Распознано:</b>\n<i>«${escapeHtml(transcript)}»</i>`,
        { parse_mode: "HTML" },
      );
      await ctx.replyWithChatAction("typing");
    }

    if (operations.length === 0) {
      await ctx.reply(
        "Не нашёл финансовых операций в сообщении.\n\n" +
          (transcript
            ? `Текст: <i>«${escapeHtml(transcript)}»</i>\n\n`
            : "") +
          "Пришлите голосом или текстом, например:\n" +
          "<i>«Пришла предоплата 45 000 за заказ от +7 701 555 44 33, минус 12 000 на материалы»</i>",
        { parse_mode: "HTML" },
      );
      return;
    }

    const dateTime = formatDateTime();
    const username = ctx.from?.username
      ? `@${ctx.from.username}`
      : `tg:${userId}`;
    const firstName = ctx.from?.first_name ?? "—";

    const usedIds = new Set<string>();
    const orders: OrderRow[] = operations.map((op) => {
      let id = generateOrderId();
      while (usedIds.has(id)) {
        id = generateOrderId();
      }
      usedIds.add(id);

      const rawPhone = (op.phone || "—").trim() || "—";
      const phoneNorm =
        rawPhone === "—" ? "" : normalizePhone(rawPhone);
      // Пишем нормализованные 10 цифр — тот же ключ, что и в getOrderStatusByPhone.
      const phone =
        phoneNorm.length >= 7
          ? phoneNorm
          : rawPhone === "—"
            ? "—"
            : rawPhone;

      return {
        id,
        dateTime,
        username,
        firstName,
        phone,
        service: op.service,
        amount: op.amount,
        status: op.status,
      };
    });

    let syncedToSheets = false;
    try {
      await appendOrdersToSheet(orders);
      syncedToSheets = true;
    } catch (sheetErr) {
      const reason =
        sheetErr instanceof Error ? sheetErr.message : String(sheetErr);
      console.error("[operation] Sheets write failed, using local fallback:", reason);
      const logPath = await saveOrdersFallback(orders, reason);
      const card = buildConfirmationCard(orders);
      await ctx.reply(
        `${card}\n\n⚠️ <b>Google Таблица временно недоступна.</b>\n` +
          `Заявка сохранена локально: <code>${escapeHtml(logPath)}</code>\n` +
          `Telegram ID: <code>${userId}</code>`,
        {
          parse_mode: "HTML",
          reply_markup: operationCardKeyboard(),
        },
      );
      await notifyAdmin(ctx, orders, transcript);
      return;
    }

    const card = buildConfirmationCard(orders);
    const syncNote = syncedToSheets
      ? ""
      : `\n\n⚠️ Sheets offline. Режим: ${isSheetsReady() ? "online" : "degraded"}`;
    await ctx.reply(`${card}${syncNote}`, {
      parse_mode: "HTML",
      reply_markup: operationCardKeyboard(),
    });

    await notifyAdmin(ctx, orders, transcript);
  } catch (err) {
    console.error("[operation] Processing failed:", err);

    if (err instanceof TranscriptionError || err instanceof ParseError) {
      await ctx.reply(`⚠️ ${escapeHtml(err.message)}`, { parse_mode: "HTML" });
      return;
    }

    if (err instanceof SheetsUnavailableError) {
      await ctx.reply(
        `⚠️ Google Таблица недоступна.\nЗаявки пишутся в <code>${escapeHtml(getFallbackLogPath())}</code>.`,
        { parse_mode: "HTML" },
      );
      return;
    }

    const message = err instanceof Error ? err.message : String(err);
    await ctx.reply(
      `⚠️ Не удалось обработать сообщение.\n${escapeHtml(message)}`,
      { parse_mode: "HTML" },
    );
  } finally {
    processingUsers.delete(userId);
  }
}

async function handleVoiceLike(
  ctx: BotContext,
  meta: { fileId: string; duration: number; fileSize?: number },
): Promise<void> {
  if (
    meta.duration > MAX_VOICE_DURATION_SEC ||
    (meta.fileSize ?? 0) > MAX_VOICE_FILE_SIZE
  ) {
    await ctx.reply(
      "Голосовое слишком длинное или большое. Лимит: 2 минуты и 19 МБ.",
    );
    return;
  }

  try {
    const downloaded = await downloadTelegramVoice(ctx, meta.fileId);
    console.log(
      `[voice] downloaded bytes=${downloaded.bytes} file=${downloaded.filename} tg=${downloaded.telegramPath}`,
    );
    await processFinanceInput(ctx, {
      voiceBuffer: downloaded.buffer,
      voiceFilename: downloaded.filename,
    });
  } catch (err) {
    console.error("[voice] Failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    await ctx.reply(`⚠️ ${escapeHtml(message)}`, { parse_mode: "HTML" });
  }
}

export function registerOperationHandlers(bot: Bot<BotContext>): void {
  bot.on("message:voice", async (ctx) => {
    const voice = ctx.message.voice;
    await handleVoiceLike(ctx, {
      fileId: voice.file_id,
      duration: voice.duration,
      fileSize: voice.file_size,
    });
  });

  // На случай, если пользователь шлёт как аудиофайл, а не voice-note
  bot.on("message:audio", async (ctx) => {
    const audio = ctx.message.audio;
    await handleVoiceLike(ctx, {
      fileId: audio.file_id,
      duration: audio.duration,
      fileSize: audio.file_size,
    });
  });

  bot.on("message:text", async (ctx, next) => {
    const text = ctx.message.text.trim();

    if (text.startsWith("/")) {
      return;
    }

    if (text === BTN_WEEKLY_BALANCE || text === BTN_CHECK_STATUS) {
      await next();
      return;
    }

    if (/^баланс$/i.test(text)) {
      await next();
      return;
    }

    if (ctx.session.step === "awaiting_phone") {
      await next();
      return;
    }

    await processFinanceInput(ctx, { text });
  });
}
