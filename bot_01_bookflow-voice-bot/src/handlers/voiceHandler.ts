import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Bot, InlineKeyboard, type Context } from "grammy";
import { config } from "../config.js";
import { downloadTelegramVoice } from "../services/telegramFile.js";
import {
  TranscriptionError,
  transcribeVoice,
} from "../services/whisperService.js";
import { processAdminRequest } from "../services/llmAdminService.js";
import {
  formatVisitDateRu,
  scheduleService,
  type Booking,
} from "../services/scheduleService.js";

const processingUsers = new Set<number>();
const MAX_DURATION_SEC = 180;
const MAX_FILE_SIZE = 19 * 1024 * 1024;

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const TRANSCRIPTION_LOG = path.join(
  PROJECT_ROOT,
  "data",
  "transcription-log.jsonl",
);

async function appendTranscriptionLog(entry: Record<string, unknown>): Promise<void> {
  try {
    await mkdir(path.dirname(TRANSCRIPTION_LOG), { recursive: true });
    await appendFile(
      TRANSCRIPTION_LOG,
      `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`,
      "utf8",
    );
  } catch (err) {
    console.error("[log] Failed to append transcription log:", err);
  }
}

interface PendingOffer {
  chatId: number;
  userId: number;
  clientName: string;
  serviceName: string;
  price: string;
  date: string;
  time: string;
  transcript: string;
  createdAt: number;
}

const pendingOffers = new Map<string, PendingOffer>();
const OFFER_TTL_MS = 30 * 60 * 1000;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function pruneOffers(): void {
  const now = Date.now();
  for (const [id, offer] of pendingOffers) {
    if (now - offer.createdAt > OFFER_TTL_MS) {
      pendingOffers.delete(id);
    }
  }
}

async function sendReminder(booking: Booking, bot: Bot): Promise<void> {
  const when = formatVisitDateRu(booking.date, booking.time);
  const text =
    `🔔 <b>Напоминание о визите</b>\n\n` +
    `Здравствуйте${booking.clientName !== "Не указано" ? `, ${escapeHtml(booking.clientName)}` : ""}!\n` +
    `Напоминаем о записи:\n` +
    `• <b>Услуга:</b> ${escapeHtml(booking.serviceName)}\n` +
    `• <b>Когда:</b> ${escapeHtml(when)}\n` +
    `• <b>Стоимость:</b> ${escapeHtml(booking.price)}\n\n` +
    `Ждём вас! Если нужно перенести — напишите или надиктуйте голосовое.`;

  await bot.api.sendMessage(booking.chatId, text, { parse_mode: "HTML" });
}

function buildBookingKeyboard(bookingId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("🔔 Тест напоминания (через 10 сек)", `test_reminder:${bookingId}`)
    .row()
    .text("❌ Отменить запись", `cancel_booking:${bookingId}`);
}

function buildOfferKeyboard(offerId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text("✅ Подтвердить запись", `confirm_offer:${offerId}`)
    .row()
    .text("❌ Отклонить", `reject_offer:${offerId}`);
}

function buildCard(params: {
  transcript: string;
  answerText: string;
  serviceName: string | null;
  price: string | null;
  date: string | null;
  time: string | null;
  clientName: string;
  booked: boolean;
  alternatives?: string[];
  bookingError?: string | null;
}): string {
  const service = params.serviceName ?? "Не определена";
  const price = params.price ?? "—";
  const when =
    params.date && params.time
      ? formatVisitDateRu(params.date, params.time)
      : "Не выбрано";

  let status: string;
  if (params.booked) {
    status = "✅ Забронировано (напоминание придет за 2 часа до визита)";
  } else if (params.bookingError) {
    status = `⚠️ Не удалось забронировать: ${params.bookingError}`;
  } else if (params.date && params.time) {
    status =
      "ℹ️ Предложен слот — нажмите «Подтвердить запись», если время подходит";
  } else {
    status = "ℹ️ Только консультация (запись не запрошена)";
  }

  let alternativesBlock = "";
  if (!params.booked && params.alternatives && params.alternatives.length > 0) {
    alternativesBlock =
      `\n• <b>Другие окна:</b> ${escapeHtml(params.alternatives.join(", "))}`;
  }

  return (
    `🗣 <b>Вы сказали:</b>\n` +
    `<i>«${escapeHtml(params.transcript)}»</i>\n\n` +
    `💬 <b>Ответ администратора BookFlow AI:</b>\n` +
    `${escapeHtml(params.answerText)}\n\n` +
    `📋 <b>Карточка записи:</b>\n` +
    `• <b>Услуга:</b> ${escapeHtml(service)}\n` +
    `• <b>Стоимость:</b> ${escapeHtml(price)}\n` +
    `• <b>Дата и время:</b> ${escapeHtml(when)}\n` +
    `• <b>Клиент:</b> ${escapeHtml(params.clientName)}\n` +
    `• <b>Статус:</b> ${status}` +
    alternativesBlock
  );
}

async function notifyAdmin(
  bot: Bot,
  booking: Booking,
  transcript: string,
): Promise<void> {
  if (config.ADMIN_CHAT_ID == null) return;

  const when = formatVisitDateRu(booking.date, booking.time);
  const text =
    `📥 <b>Новая запись через BookFlow AI</b>\n\n` +
    `• <b>Клиент:</b> ${escapeHtml(booking.clientName)} (user ${booking.userId})\n` +
    `• <b>Услуга:</b> ${escapeHtml(booking.serviceName)}\n` +
    `• <b>Когда:</b> ${escapeHtml(when)}\n` +
    `• <b>Стоимость:</b> ${escapeHtml(booking.price)}\n` +
    `• <b>ID записи:</b> <code>${escapeHtml(booking.id)}</code>\n\n` +
    `<b>Голосовой запрос:</b>\n<i>«${escapeHtml(transcript)}»</i>`;

  try {
    await bot.api.sendMessage(config.ADMIN_CHAT_ID, text, {
      parse_mode: "HTML",
    });
  } catch (err) {
    console.error("[admin] Failed to notify admin chat:", err);
  }
}

async function createBookingAndRemind(
  bot: Bot,
  params: {
    date: string;
    time: string;
    chatId: number;
    userId: number;
    clientName: string;
    serviceName: string;
    price: string;
    transcript: string;
  },
): Promise<Booking> {
  const booking = await scheduleService.bookSlot({
    date: params.date,
    time: params.time,
    chatId: params.chatId,
    userId: params.userId,
    clientName: params.clientName,
    serviceName: params.serviceName,
    price: params.price,
  });
  scheduleService.scheduleBookingReminder(booking, (b) =>
    sendReminder(b, bot),
  );
  await notifyAdmin(bot, booking, params.transcript);
  return booking;
}

export function registerHandlers(bot: Bot): void {
  bot.command("start", async (ctx) => {
    const name = ctx.from?.first_name ?? "друг";
    await ctx.reply(
      `👋 Здравствуйте, ${name}!\n\n` +
        `Я <b>BookFlow AI</b> — голосовой ИИ-администратор клиники в Алматы.\n\n` +
        `Надиктуйте голосовое сообщение, например:\n` +
        `<i>«Здравствуйте, сколько стоит комплексная чистка зубов и есть ли свободное окно завтра после 14:00? Меня зовут Алина»</i>\n\n` +
        `Я расшифрую речь, отвечу по прайсу (в тенге ₸) и FAQ, подберу слот и забронирую визит с напоминанием за 2 часа.`,
      { parse_mode: "HTML" },
    );
  });

  bot.on("message:text", async (ctx) => {
    if (ctx.message.text.startsWith("/")) return;
    await ctx.reply(
      "Спасибо! Для записи и вопросов по услугам удобнее надиктовать <b>голосовое сообщение</b> — " +
        "я лучше пойму детали и сразу сверюсь с расписанием.\n\n" +
        "Или нажмите /start, чтобы увидеть пример.",
      { parse_mode: "HTML" },
    );
  });

  bot.on("message:voice", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    if (processingUsers.has(userId)) {
      await ctx.reply(
        "⏳ Подождите, я еще расшифровываю ваше предыдущее сообщение.",
      );
      return;
    }

    const voice = ctx.message.voice;
    if (
      voice.duration > MAX_DURATION_SEC ||
      (voice.file_size ?? 0) > MAX_FILE_SIZE
    ) {
      void appendTranscriptionLog({
        event: "voice_rejected_too_long",
        userId,
        voiceDurationSec: voice.duration,
        voiceFileSize: voice.file_size ?? null,
        maxDurationSec: MAX_DURATION_SEC,
        maxFileSize: MAX_FILE_SIZE,
      });
      await ctx.reply(
        "Голосовое слишком длинное. Пожалуйста, запишите сообщение короче 3 минут — так я точнее разберу запрос.",
      );
      return;
    }

    processingUsers.add(userId);
    let statusMsg: { message_id: number; chat: { id: number } } | null = null;

    try {
      await ctx.replyWithChatAction("typing");
      statusMsg = await ctx.reply("🎙 Слушаю голосовое и сверяю расписание...");

      const { buffer, filename } = await downloadTelegramVoice(
        ctx,
        voice.file_id,
      );

      await ctx.replyWithChatAction("typing");
      const transcript = await transcribeVoice(buffer, filename);

      await appendTranscriptionLog({
        event: "transcription_ok",
        userId,
        chatId: ctx.chat.id,
        voiceDurationSec: voice.duration,
        voiceFileSize: voice.file_size ?? null,
        audioBytes: buffer.length,
        filename,
        transcript,
      });

      await ctx.replyWithChatAction("typing");
      const admin = await processAdminRequest(transcript);

      await appendTranscriptionLog({
        event: "llm_structured",
        userId,
        intent: admin.intent,
        service_name: admin.service_name,
        price: admin.price,
        client_name: admin.client_name,
        booking_date: admin.booking_date,
        booking_time: admin.booking_time,
        is_slot_available: admin.is_slot_available,
        summary_tasks: admin.summary_tasks,
      });

      let booking: Booking | null = null;
      let bookingError: string | null = null;
      let offerId: string | null = null;

      const wantsBooking =
        admin.intent === "booking" ||
        admin.intent === "booking_and_consultation";

      const canBookExact =
        wantsBooking &&
        admin.is_slot_available &&
        admin.booking_date &&
        admin.booking_time &&
        admin.service_name;

      if (canBookExact) {
        try {
          booking = await createBookingAndRemind(bot, {
            date: admin.booking_date!,
            time: admin.booking_time!,
            chatId: ctx.chat.id,
            userId,
            clientName: admin.client_name,
            serviceName: admin.service_name!,
            price: admin.price ?? "—",
            transcript,
          });
        } catch (bookErr) {
          console.error("[booking] Failed to book slot:", bookErr);
          bookingError =
            bookErr instanceof Error
              ? bookErr.message
              : "слот недоступен";
        }
      } else if (
        wantsBooking &&
        admin.booking_date &&
        admin.booking_time &&
        admin.service_name
      ) {
        pruneOffers();
        offerId = `of_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        pendingOffers.set(offerId, {
          chatId: ctx.chat.id,
          userId,
          clientName: admin.client_name,
          serviceName: admin.service_name,
          price: admin.price ?? "—",
          date: admin.booking_date,
          time: admin.booking_time,
          transcript,
          createdAt: Date.now(),
        });
      }

      const card = buildCard({
        transcript,
        answerText: admin.answer_text,
        serviceName: admin.service_name,
        price: admin.price,
        date: booking?.date ?? admin.booking_date,
        time: booking?.time ?? admin.booking_time,
        clientName: admin.client_name,
        booked: booking !== null,
        alternatives: admin.alternative_slots,
        bookingError,
      });

      if (statusMsg) {
        try {
          await ctx.api.deleteMessage(statusMsg.chat.id, statusMsg.message_id);
        } catch {
          // сообщение уже удалено или недоступно — игнорируем
        }
      }

      let replyMarkup: InlineKeyboard | undefined;
      if (booking) {
        replyMarkup = buildBookingKeyboard(booking.id);
      } else if (offerId) {
        replyMarkup = buildOfferKeyboard(offerId);
      }

      await ctx.reply(card, {
        parse_mode: "HTML",
        reply_markup: replyMarkup,
      });
    } catch (err) {
      console.error("[voice] Processing failed:", err);

      if (statusMsg) {
        try {
          await ctx.api.deleteMessage(statusMsg.chat.id, statusMsg.message_id);
        } catch {
          // ignore
        }
      }

      if (err instanceof TranscriptionError) {
        await ctx.reply(`⚠️ ${err.message}`);
      } else {
        const message = err instanceof Error ? err.message : String(err);
        await ctx.reply(
          `⚠️ Не удалось обработать голосовое сообщение.\n${escapeHtml(message)}\n\nПопробуйте ещё раз чуть позже.`,
          { parse_mode: "HTML" },
        );
      }
    } finally {
      processingUsers.delete(userId);
    }
  });

  bot.callbackQuery(/^confirm_offer:(.+)$/, async (ctx) => {
    const offerId = ctx.match[1];
    const offer = pendingOffers.get(offerId);
    const userId = ctx.from?.id;

    if (!offer || userId !== offer.userId) {
      await ctx.answerCallbackQuery({
        text: "Предложение устарело. Надиктуйте голосовое ещё раз.",
        show_alert: true,
      });
      return;
    }

    try {
      const booking = await createBookingAndRemind(bot, offer);
      pendingOffers.delete(offerId);
      await ctx.answerCallbackQuery({ text: "Запись подтверждена" });
      await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });
      await ctx.reply(
        `✅ Запись подтверждена на <b>${escapeHtml(formatVisitDateRu(booking.date, booking.time))}</b>.\n` +
          `Напоминание придёт за 2 часа до визита.`,
        {
          parse_mode: "HTML",
          reply_markup: buildBookingKeyboard(booking.id),
        },
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await ctx.answerCallbackQuery({
        text: "Не удалось забронировать",
        show_alert: true,
      });
      await ctx.reply(`⚠️ ${escapeHtml(message)}`, { parse_mode: "HTML" });
    }
  });

  bot.callbackQuery(/^reject_offer:(.+)$/, async (ctx) => {
    const offerId = ctx.match[1];
    const offer = pendingOffers.get(offerId);
    if (offer && ctx.from?.id === offer.userId) {
      pendingOffers.delete(offerId);
    }
    await ctx.answerCallbackQuery({ text: "Предложение отклонено" });
    await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });
    await ctx.reply(
      "Хорошо, запись не создана. Надиктуйте другое удобное время — подберём новый слот.",
    );
  });

  bot.callbackQuery(/^test_reminder:(.+)$/, async (ctx) => {
    const bookingId = ctx.match[1];
    const userId = ctx.from?.id;
    const booking = await scheduleService.getBooking(bookingId);

    if (!booking || booking.cancelled || userId !== booking.userId) {
      await ctx.answerCallbackQuery({
        text: "Запись не найдена или это не ваша запись",
        show_alert: true,
      });
      return;
    }

    await ctx.answerCallbackQuery({ text: "Тест напоминания запущен…" });

    try {
      await scheduleService.scheduleTestReminder(bookingId, (b) =>
        sendReminder(b, bot),
      );
      await ctx.reply(
        "⏱ Тестовое напоминание отправится через ~10 секунд. Оставайтесь в чате.",
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await ctx.reply(`Не удалось запустить тест: ${message}`);
    }
  });

  bot.callbackQuery(/^cancel_booking:(.+)$/, async (ctx) => {
    const bookingId = ctx.match[1];
    const userId = ctx.from?.id;
    const booking = await scheduleService.getBooking(bookingId);

    if (!booking || booking.cancelled) {
      await ctx.answerCallbackQuery({
        text: "Запись уже отменена или не найдена",
        show_alert: true,
      });
      return;
    }

    if (userId !== booking.userId) {
      await ctx.answerCallbackQuery({
        text: "Отменить можно только свою запись",
        show_alert: true,
      });
      return;
    }

    const ok = await scheduleService.cancelBooking(bookingId);

    if (ok) {
      await ctx.answerCallbackQuery({ text: "Запись отменена" });
      await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() });
      await ctx.reply(
        "❌ Запись отменена. Слот снова свободен. Надиктуйте новое голосовое, если хотите перезаписаться.",
      );

      if (config.ADMIN_CHAT_ID != null) {
        try {
          await bot.api.sendMessage(
            config.ADMIN_CHAT_ID,
            `❌ Клиент отменил запись <code>${escapeHtml(bookingId)}</code>`,
            { parse_mode: "HTML" },
          );
        } catch (err) {
          console.error("[admin] Cancel notify failed:", err);
        }
      }
    } else {
      await ctx.answerCallbackQuery({
        text: "Запись уже отменена или не найдена",
        show_alert: true,
      });
    }
  });
}

/** Восстанавливает таймеры напоминаний после рестарта процесса. */
export async function restoreReminders(bot: Bot): Promise<void> {
  await scheduleService.ensureHorizon(7);
  await scheduleService.restoreReminders((booking) =>
    sendReminder(booking, bot),
  );
}

/** Экспорт для тестов / расширения. */
export type { Context };
