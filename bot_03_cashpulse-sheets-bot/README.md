# CashPulse — голосовой учёт финансов для микробизнеса

Telegram-бот: предприниматель пишет или надиктовывает операции свободным текстом — бот разносит суммы по статьям в Google Sheets и показывает баланс за неделю.

**GitHub:** https://github.com/nurimadi84-coder/7-telegram-bots/tree/main/bot_03_cashpulse-sheets-bot

---

## Для кого и какую боль решает

| | |
|---|---|
| **ЦА** | Самозанятые, фрилансеры, небольшие мастерские и торговые точки |
| **Боль** | Забытые расходы и предоплаты → нет картины чистой прибыли, кассовые разрывы |
| **Киллер-фича** | Одна фраза «Пришла предоплата 45 000… минус 12 000 на материалы» → строки в таблице + сводка |

---

## Как это работает

1. `/start` — главное меню.
2. Голос или текст с операциями → Whisper (если голос) → LLM-парсинг сумм, категорий, контрагентов.
3. Запись строк в Google Таблицу + HTML-карточка подтверждения с ID.
4. **📊 Баланс за неделю** — поступления, расходы, чистая прибыль за 7 дней.
5. **🔍 Статус по телефону** — поиск заказов/оплат по номеру клиента (нормализация `+7` / `8`).

**Пример:**  
> «Пришла предоплата 45 000 за заказ от +7 701 555 44 33, минус 12 000 на материалы»  
→ две строки: `+45000` и `-12000`.

---

## Стек

- Node.js 20+ / TypeScript / grammY
- OpenAI Whisper + LLM (`gpt-4o-mini`)
- Google Sheets API (сервисный аккаунт)
- zod + dotenv

---

## Быстрый старт

```bash
cd bot_03_cashpulse-sheets-bot
npm install
cp .env.example .env
```

### Переменные окружения

| Переменная | Описание |
|---|---|
| `BOT_TOKEN` | Токен от [@BotFather](https://t.me/BotFather) |
| `OPENAI_API_KEY` | Ключ OpenAI (Whisper + LLM) |
| `OPENAI_BASE_URL` | По умолчанию `https://api.openai.com/v1` |
| `LLM_MODEL` | По умолчанию `gpt-4o-mini` |
| `GOOGLE_SPREADSHEET_ID` | ID таблицы (между `/d/` и `/edit` в URL) |
| `GOOGLE_CREDENTIALS_PATH` | Путь к `credentials.json` |
| `GOOGLE_SHEET_NAME` | Имя листа, по умолчанию `Операции` |
| `CURRENCY_SYMBOL` | Символ валюты, по умолчанию `₸` |
| `ADMIN_CHAT_ID` | Telegram chat id для уведомлений |

### Google Sheets (сервисный аккаунт)

1. Создайте пустую Google Таблицу и скопируйте **Spreadsheet ID**.
2. В [Google Cloud Console](https://console.cloud.google.com/) включите **Google Sheets API**.
3. Создайте Service Account → Keys → JSON → сохраните как `credentials.json` в корне проекта.
4. Выдайте `client_email` права **Редактор** на таблицу.

При первом запуске бот сам проставит заголовки, если лист пустой.

### Запуск

```bash
npm run dev      # разработка (tsx watch)
npm run build
npm start
```

---

## Структура

```text
src/
  index.ts
  config.ts
  types/finance.ts
  services/googleSheets.ts
  services/telegramVoice.ts
  services/financeParser.ts
  keyboards/menus.ts
  handlers/operationHandler.ts
  handlers/queryHandler.ts
```

## Безопасность

- `credentials.json` и `.env` в `.gitignore` — не коммитьте их.
- Сервисному аккаунту выдавайте доступ только к нужной таблице.
