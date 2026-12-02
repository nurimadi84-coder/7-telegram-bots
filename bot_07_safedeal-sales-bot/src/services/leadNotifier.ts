import type { Context, SessionFlavor } from "grammy";
import { config } from "../config.js";
import type { SalesDecision, SessionData } from "../types/sales.js";

export type LeadNotifyContext = Context & SessionFlavor<SessionData>;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatClientLabel(ctx: LeadNotifyContext): string {
  const from = ctx.from;
  const name =
    [from?.first_name, from?.last_name].filter(Boolean).join(" ").trim() ||
    "Без имени";
  const username = from?.username ? `@${from.username}` : "без username";
  const id = from?.id ?? "—";
  return `${escapeHtml(name)} (${escapeHtml(username)} | ID: <code>${escapeHtml(String(id))}</code>)`;
}

/**
 * Отправляет HTML-карточку горячего лида в ADMIN_CHAT_ID.
 * Все динамические поля экранируются через escapeHtml.
 */
export async function notifyManagerAboutHotLead(
  ctx: LeadNotifyContext,
  decision: SalesDecision,
): Promise<void> {
  const phone =
    decision.extractedPhone ??
    ctx.session.phone ??
    "не указан";

  const trigger =
    decision.triggerReason ??
    "Клиент выразил готовность к покупке / консультации";

  const plan =
    decision.selectedPlan ??
    ctx.session.selectedPlan ??
    "не выбран";

  const summary =
    decision.clientSummary?.trim() ||
    ctx.session.clientSummary?.trim() ||
    "Контекст ещё уточняется";

  const card = [
    "🔥 <b>ГОРЯЧИЙ ЛИД — SafeDeal AI</b>",
    "",
    `👤 <b>Клиент:</b> ${formatClientLabel(ctx)}`,
    `📞 <b>Телефон:</b> <code>${escapeHtml(phone)}</code>`,
    `🎯 <b>Триггер:</b> ${escapeHtml(trigger)}`,
    `📦 <b>Тариф / запрос:</b> ${escapeHtml(plan)}`,
    `📝 <b>Контекст диалога (СПИН):</b> ${escapeHtml(summary)}`,
    "",
    "⚡ <i>Требуется выставить счет / провести бесплатную консультацию.</i>",
  ].join("\n");

  await ctx.api.sendMessage(config.ADMIN_CHAT_ID, card, {
    parse_mode: "HTML",
  });
}

/**
 * Уведомление с учётом предыдущего телефона (до обновления сессии salesAgent):
 * первая карточка при isHotLead, повтор — если клиент дописал телефон.
 */
export async function maybeNotifyHotLead(
  ctx: LeadNotifyContext,
  decision: SalesDecision,
  previousPhone: string | null,
): Promise<boolean> {
  if (!decision.isHotLead) {
    return false;
  }

  const phoneJustAppeared = Boolean(
    decision.extractedPhone &&
      decision.extractedPhone !== previousPhone &&
      ctx.session.leadNotified,
  );

  const shouldSend = !ctx.session.leadNotified || phoneJustAppeared;
  if (!shouldSend) {
    return false;
  }

  await notifyManagerAboutHotLead(ctx, decision);
  ctx.session.leadNotified = true;
  return true;
}
