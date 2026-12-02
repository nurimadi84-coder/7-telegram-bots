import { InlineKeyboard, Keyboard } from "grammy";

export const BTN_WEEKLY_BALANCE = "📊 Баланс за неделю";
export const BTN_CHECK_STATUS = "📦 Проверить статус заказа";

export function mainMenuKeyboard(): Keyboard {
  return new Keyboard()
    .text(BTN_WEEKLY_BALANCE)
    .row()
    .text(BTN_CHECK_STATUS)
    .resized()
    .persistent();
}

export function operationCardKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("📦 Проверить статус заказа", "action:check_status")
    .row()
    .text("📊 Баланс за неделю", "action:weekly_balance");
}
