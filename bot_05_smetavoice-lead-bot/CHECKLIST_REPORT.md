# Отчёт проверок — SmetaVoice Lead Bot

**Бот:** [@SmetaVoice_Lead_bot](https://t.me/SmetaVoice_Lead_bot)  
**Дата проверки:** 29.11.2026  
**Стек:** Node.js + TypeScript + grammY  
**Проект:** `smetavoice-lead-bot/`

---

## Чек-лист

| # | Критерий | Статус | Доказательство |
| --- | --- | --- | --- |
| 1 | **/start:** яркое приветствие, логотип/картинка и понятное меню кнопок | ✅ Пройдено | `/start` шлёт баннер `assets/smetavoice-welcome.jpg` + caption + Inline-меню. Live-проба: `message_id: 14`, `has_photo: true` |
| 2 | **Интерактивные кнопки:** разделы Услуги, Цены, О нас, Оставить заявку | ✅ Пройдено | InlineKeyboard: `menu:services`, `menu:prices`, `menu:about`, `lead:start` |
| 3 | **Пошаговая воронка:** имя → телефон (или «Поделиться контактом») → суть задачи | ✅ Пройдено | FSM: `awaiting_name` → `awaiting_phone` (`request_contact` + ручной ввод) → `awaiting_comment` |
| 4 | **Уведомление менеджеру** в личные сообщения | ✅ Пройдено | HTML-карточка в `TELEGRAM_ADMIN_CHAT_ID=1088569773`. Live-проба лида: `message_id: 15` |
| 5 | **Обработка отмены:** возврат в главное меню («⬅️ …») | ✅ Пройдено | Inline `menu:main`, Reply «⬅️ В главное меню», сброс FSM + `remove_keyboard` |
| 6 | **Отчёт проверок** `.md` с логами и результатами | ✅ Пройдено | Этот файл |

---

## Лог запуска бота

Источник: терминал `npm run dev` (`tsx watch src/index.ts`).

```text
> smetavoice-lead-bot@1.0.0 dev
> tsx watch src/index.ts

SmetaVoice lead bot is starting…
Bot @SmetaVoice_Lead_bot is running.
… (hot-reload после правок) …
SmetaVoice lead bot is starting…
Bot @SmetaVoice_Lead_bot is running.
```

Статус процесса на момент отчёта: **running**, крашей нет.

---

## Результаты тестирования

### A. Сборка TypeScript

```text
> npm run build
> tsc
```

**Результат:** exit code `0`.

### B. Автопроверки логики (`node scripts/verify-reliability.mjs`)

```text
All 44 assertions passed.
```

Покрыто: структура SPEC, порядок хендлеров, `remove_keyboard` на всех путях выхода с шага телефона, `escapeHtml`, валидация телефона (accept/reject), UX при сбое админ-чата, `.env` в `.gitignore`.

### C. Live Telegram API (29.11.2026)

```json
{
  "bot": "SmetaVoice_Lead_bot",
  "welcome_image_bytes": 198100,
  "start_photo_probe": {
    "message_id": 14,
    "has_photo": true
  },
  "lead_notify_probe": {
    "message_id": 15,
    "chat_id": 1088569773
  }
}
```

| Проба | Что проверяли | Итог |
| --- | --- | --- |
| `getMe` | Токен и username | `@SmetaVoice_Lead_bot`, `is_bot: true` |
| `sendPhoto` | Баннер + caption + 4 кнопки меню | `message_id: 14` |
| `sendMessage` HTML | Карточка лида менеджеру | `message_id: 15` → chat `1088569773` |

### D. Соответствие экранам бота

1. **/start** → снимает Reply-клавиатуру → фото-баннер SmetaVoice + приветствие + 4 кнопки.  
2. **Каталог / Услуги**, **Цены**, **О компании** → текст раздела + «⬅️ В главное меню».  
3. **Оставить заявку** → Шаг 1 имя → Шаг 2 телефон (`📱 Отправить номер телефона`) → Шаг 3 комментарий → подтверждение пользователю + карточка менеджеру.  
4. Отмена с любого шага через «⬅️ В главное меню» сбрасывает FSM.

---

## Замечания по надёжности (уже в коде)

- `editOrReply` — защита от ошибки «message is not modified».
- `removeReplyKeyboardIfNeeded` — снятие `request_contact`-клавиатуры при inline-возврате с шага телефона.
- `sendLeadToAdmin` возвращает `boolean`; при сбое доставки пользователь получает честное сообщение.
- Время в карточке лида: `Asia/Yekaterinburg` (UTC+5).

---

## Итог

**Все 6 пунктов чек-листа выполнены.**  
Бот онлайн: **@SmetaVoice_Lead_bot**. Для ручной smoke-проверки: `/start` → заявка → убедиться, что карточка пришла в личку менеджера (как пробы `14` / `15`).
