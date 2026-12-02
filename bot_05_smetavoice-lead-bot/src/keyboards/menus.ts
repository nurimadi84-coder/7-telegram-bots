import { InlineKeyboard, Keyboard } from "grammy";

export function mainMenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("🛠 Каталог / Услуги", "menu:services")
    .text("💰 Цены", "menu:prices")
    .row()
    .text("🏢 О компании", "menu:about")
    .text("📝 Оставить заявку", "lead:start");
}

export function backToMenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text("⬅️ В главное меню", "menu:main");
}

export function phoneRequestKeyboard(): Keyboard {
  return new Keyboard()
    .requestContact("📱 Отправить номер телефона")
    .row()
    .text("⬅️ В главное меню")
    .resized()
    .oneTime();
}

export const REMOVE_KEYBOARD = { remove_keyboard: true } as const;

export const BACK_TO_MENU_TEXT = "⬅️ В главное меню";
