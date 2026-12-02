import type { Bot, Context, SessionFlavor } from "grammy";
import { Keyboard } from "grammy";
import {
  assertFileSizeOk,
  detectDocumentKind,
  extractContractText,
} from "../services/documentParser.js";
import { escapeHtml, maybeNotifyHotLead } from "../services/leadNotifier.js";
import {
  extractPhone,
  runSalesAgent,
} from "../services/salesAgent.js";
import {
  clearSession,
  type SessionData,
} from "../types/sales.js";
import { config } from "../config.js";

export type SafeDealContext = Context & SessionFlavor<SessionData>;

/** Защита от параллельных запросов одного пользователя. */
const processingUsers = new Set<number>();

const START_TEXT = [
  "Здравствуйте! Я консультант <b>SafeDeal AI</b> — помогаю фрилансерам, агентствам и малому бизнесу быстро находить опасные пункты в договорах до подписания.",
  "",
  "Загрузите PDF или DOCX — за ~20 секунд подсвечу главные риски и дам готовые формулировки для правок / протокола разногласий. Есть бесплатный тест-разбор одного договора и короткая консультация.",
  "",
  "Какие договоры вам приходится подписывать чаще всего — на услуги, поставку или аренду?",
].join("\n");

function contactKeyboard(): Keyboard {
  return new Keyboard()
    .requestContact("📱 Отправить мой номер телефона")
    .resized()
    .persistent();
}

async function withTyping(
  ctx: SafeDealContext,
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

async function downloadTelegramFile(
  ctx: SafeDealContext,
  fileId: string,
): Promise<Buffer> {
  const file = await ctx.api.getFile(fileId);
  if (!file.file_path) {
    throw new Error("Telegram не вернул путь к файлу");
  }

  const url = `https://api.telegram.org/file/bot${config.BOT_TOKEN}/${file.file_path}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Не удалось скачать файл: HTTP ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function replySalesDecision(
  ctx: SafeDealContext,
  decision: Awaited<ReturnType<typeof runSalesAgent>>,
  previousPhone: string | null,
): Promise<void> {
  let adminNotifyFailed = false;
  try {
    await maybeNotifyHotLead(ctx, decision, previousPhone);
  } catch (err) {
    adminNotifyFailed = decision.isHotLead;
    console.error("[SafeDeal] Failed to notify admin about hot lead:", err);
  }

  let replyText = decision.replyText;
  if (adminNotifyFailed) {
    replyText = `${replyText}\n\nЗаявку зафиксировал. Если менеджер не напишет в течение 10 минут — пришлите номер ещё раз.`;
    if (!replyText.trimEnd().endsWith("?")) {
      replyText = `${replyText.trimEnd()}\n\nКакой договор планируете проверить первым?`;
    }
  }

  await ctx.reply(escapeHtml(replyText), {
    parse_mode: "HTML",
    reply_markup: contactKeyboard(),
  });
}

export function registerChatHandlers(bot: Bot<SafeDealContext>): void {
  bot.command("start", async (ctx) => {
    clearSession(ctx.session);
    await ctx.reply(START_TEXT, {
      parse_mode: "HTML",
      reply_markup: contactKeyboard(),
    });
  });

  bot.command("reset", async (ctx) => {
    clearSession(ctx.session);
    await ctx.reply(
      "Контекст диалога сброшен. Можно начать заново.\n\nКакие договоры вам приходится подписывать чаще всего — на услуги, поставку или аренду?",
      { reply_markup: contactKeyboard() },
    );
  });

  bot.on("message:contact", async (ctx) => {
    const contact = ctx.message.contact;
    const phone = contact.phone_number?.trim();
    if (!phone) {
      await ctx.reply(
        "Не удалось прочитать номер из контакта. Какой номер телефона удобнее написать текстом?",
        { reply_markup: contactKeyboard() },
      );
      return;
    }

    const normalized = phone.startsWith("+") ? phone : `+${phone}`;
    const userText = `Вот мой номер телефона: ${normalized}. Согласен на бесплатную консультацию / выставление счета.`;

    await withTyping(ctx, async () => {
      try {
        const previousPhone = ctx.session.phone;
        const decision = await runSalesAgent({
          session: ctx.session,
          userText,
        });

        if (!decision.extractedPhone) {
          decision.extractedPhone = extractPhone(normalized) ?? normalized;
        }
        decision.isHotLead = true;
        if (!decision.triggerReason) {
          decision.triggerReason =
            "Клиент отправил контакт через кнопку Telegram";
        }

        await replySalesDecision(ctx, decision, previousPhone);
      } catch (err) {
        console.error("[SafeDeal] contact handler error:", err);
        await ctx.reply(
          "Не удалось зафиксировать номер. Попробуйте ещё раз или напишите телефон текстом.\n\nНа какой номер удобнее связаться?",
          { reply_markup: contactKeyboard() },
        );
      }
    });
  });

  bot.on("message:document", async (ctx) => {
    const doc = ctx.message.document;
    const kind = detectDocumentKind(doc.file_name, doc.mime_type);

    if (!kind) {
      await ctx.reply(
        "Сейчас принимаю договоры в формате PDF или DOCX (до 10 МБ).\n\nКакой файл удобнее загрузить — PDF или DOCX?",
        { reply_markup: contactKeyboard() },
      );
      return;
    }

    await withTyping(ctx, async () => {
      let statusMsgId: number | undefined;
      try {
        assertFileSizeOk(doc.file_size);

        const statusMsg = await ctx.reply(
          "📄 Получил договор. Извлекаю текст и ищу самый опасный пункт — обычно это занимает около 20 секунд…",
        );
        statusMsgId = statusMsg.message_id;

        const buffer = await downloadTelegramFile(ctx, doc.file_id);
        const contractText = await extractContractText(buffer, kind);

        const previousPhone = ctx.session.phone;
        const caption = ctx.message.caption?.trim() ?? "";
        const decision = await runSalesAgent({
          session: ctx.session,
          userText:
            caption ||
            `Клиент загрузил договор «${doc.file_name ?? kind.toUpperCase()}» на экспресс-демо.`,
          contractText,
        });

        await replySalesDecision(ctx, decision, previousPhone);
      } catch (err) {
        console.error("[SafeDeal] document handler error:", err);
        const detail =
          err instanceof Error ? err.message : "Неизвестная ошибка обработки файла";
        await ctx.reply(
          `${escapeHtml(detail)}\n\nКакой другой PDF или DOCX договора удобнее загрузить для демо-проверки?`,
          {
            parse_mode: "HTML",
            reply_markup: contactKeyboard(),
          },
        );
      } finally {
        if (statusMsgId !== undefined) {
          try {
            await ctx.api.deleteMessage(ctx.chat.id, statusMsgId);
          } catch {
            // статусное сообщение могло быть уже недоступно
          }
        }
      }
    });
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (!text || text.startsWith("/")) return;

    await withTyping(ctx, async () => {
      try {
        const previousPhone = ctx.session.phone;
        const decision = await runSalesAgent({
          session: ctx.session,
          userText: text,
        });
        await replySalesDecision(ctx, decision, previousPhone);
      } catch (err) {
        console.error("[SafeDeal] text handler error:", err);
        await ctx.reply(
          "Произошла ошибка при генерации ответа. Попробуйте ещё раз чуть позже.\n\nКакой вопрос по проверке договора обсудим первым?",
          { reply_markup: contactKeyboard() },
        );
      }
    });
  });
}
