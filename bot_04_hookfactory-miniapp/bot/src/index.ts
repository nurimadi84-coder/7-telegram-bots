import { Bot, Keyboard } from "grammy";
import { z } from "zod";
import { resolveOrderFromCatalog, type ResolvedOrder } from "./catalog.js";
import { config } from "./config.js";

const orderSchema = z.object({
  orderId: z.string().min(1),
  packageId: z.string().min(1),
  optionIds: z.array(z.string()).default([]),
  toneId: z.string().min(1),
  topic: z.string(),
});

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatPrice(value: number): string {
  return `${value.toLocaleString("ru-RU")} ₸`;
}

function buildOrderCard(order: ResolvedOrder): string {
  const optionsBlock =
    order.options.length > 0
      ? order.options
          .map(
            (o) =>
              `• ${escapeHtml(o.title)} (+${formatPrice(o.price)})`,
          )
          .join("\n")
      : "• без дополнительных опций";

  const topicLine = order.topic.trim()
    ? escapeHtml(order.topic.trim())
    : "не указана";

  return [
    `🎬 <b>Заказ #${escapeHtml(order.orderId)} принят — HookFactory AI</b>`,
    "",
    `📦 <b>Тариф:</b> ${escapeHtml(order.packageTitle)} — ${formatPrice(order.packagePrice)}`,
    `✨ <b>Доп. опции:</b>`,
    optionsBlock,
    `🎭 <b>Подача:</b> ${escapeHtml(order.tone)}`,
    `🎯 <b>Тема / ниша:</b> ${topicLine}`,
    "",
    `💰 <b>Итого к оплате: ${formatPrice(order.totalPrice)}</b>`,
    "",
    `🎙 <i>Отправьте голосовую заметку на 1 минуту или тезисы ответным сообщением — менеджер продолжит генерацию.</i>`,
  ].join("\n");
}

function clientLabel(ctx: {
  from?: {
    id: number;
    username?: string;
    first_name?: string;
    last_name?: string;
  };
}): string {
  const from = ctx.from;
  if (!from) return "неизвестный пользователь";
  if (from.username) return `@${escapeHtml(from.username)}`;
  const name = [from.first_name, from.last_name].filter(Boolean).join(" ");
  return `${escapeHtml(name || "без имени")} (ID: ${from.id})`;
}

const bot = new Bot(config.BOT_TOKEN);

bot.use(async (ctx, next) => {
  const text =
    ctx.message?.text ??
    (ctx.message?.web_app_data ? "web_app_data" : Object.keys(ctx.update).join(","));
  console.log(`[update ${ctx.update.update_id}] ${text}`);
  await next();
});

bot.command("start", async (ctx) => {
  console.log(`[start] from ${ctx.from?.id} (@${ctx.from?.username ?? "—"})`);
  const keyboard = new Keyboard()
    .webApp("🎬 Собрать сценарий (Mini App)", config.WEBAPP_URL)
    .resized();

  await ctx.reply(
    [
      "👋 Привет! Я <b>HookFactory</b> — ИИ-сценарист для Reels и Shorts.",
      "",
      "Откройте Mini App <b>только кнопкой ниже</b> — так заказ гарантированно придёт в этот чат.",
      "Соберите пакет: базовый тариф, доп. опции и стиль подачи.",
    ].join("\n"),
    {
      parse_mode: "HTML",
      reply_markup: keyboard,
    },
  );
});

bot.on("message:web_app_data", async (ctx) => {
  const raw = ctx.message.web_app_data.data;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    await ctx.reply(
      "Не удалось прочитать данные заказа. Откройте Mini App ещё раз и повторите оформление.",
    );
    return;
  }

  const result = orderSchema.safeParse(parsed);
  if (!result.success) {
    await ctx.reply(
      "Данные заказа повреждены или неполные. Попробуйте оформить заказ снова через Mini App.",
    );
    return;
  }

  const order = resolveOrderFromCatalog(result.data);
  if (!order) {
    await ctx.reply(
      "Не удалось сопоставить тариф/опции с каталогом. Обновите Mini App через кнопку бота и повторите заказ.",
    );
    return;
  }

  const card = buildOrderCard(order);

  await ctx.reply(card, { parse_mode: "HTML" });

  if (config.ADMIN_CHAT_ID !== undefined) {
    const adminCard = [
      `🔔 <b>Новый заказ HookFactory</b>`,
      `👤 Клиент: ${clientLabel(ctx)}`,
      "",
      card,
    ].join("\n");

    try {
      await ctx.api.sendMessage(config.ADMIN_CHAT_ID, adminCard, {
        parse_mode: "HTML",
      });
    } catch (err) {
      console.error("Failed to notify admin:", err);
    }
  }
});

bot.catch(async (err) => {
  console.error("Bot error:", err);
  try {
    const ctx = err.ctx;
    if (ctx.chat) {
      await ctx.api.sendMessage(
        ctx.chat.id,
        "⚠️ Произошла ошибка. Нажмите /start и откройте Mini App кнопкой внизу.",
      );
    }
  } catch (notifyErr) {
    console.error("Failed to notify user:", notifyErr);
  }
});

console.log("HookFactory bot starting…");

async function main() {
  await bot.api.deleteWebhook({ drop_pending_updates: false });

  // Menu Button web_app ломает sendData (Telegram доставляет web_app_data
  // только при запуске с Keyboard web_app). Держим обычное меню команд.
  try {
    await bot.api.setChatMenuButton({
      menu_button: { type: "commands" },
    });
    console.log("Menu Button set to commands (Keyboard web_app required for orders)");
  } catch (err) {
    console.error("Failed to set Menu Button:", err);
  }

  await bot.start({
    onStart: (info) => {
      console.log(`Bot @${info.username} is running (polling)`);
    },
  });
}

main().catch((err) => {
  console.error("Fatal bot start error:", err);
  process.exit(1);
});
