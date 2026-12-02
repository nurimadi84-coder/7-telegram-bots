# CashPulse — Голосовой учёт финансов для микробизнеса

Telegram-бот на **Node.js 20+ / TypeScript / grammY / OpenAI / Google Sheets**.

Предприниматель отправляет голосовое или текст в свободной форме — бот расшифровывает речь (Whisper), парсит операции через LLM, пишет строки в Google Таблицу и показывает карточку подтверждения с ID. Кнопка **«📊 Баланс за неделю»** считает чистую прибыль за 7 дней.

## Быстрый старт

### 1. Установка

```bash
cd cashpulse-sheets-bot
npm install
cp .env.example .env
```

Заполните `.env`:

| Переменная | Описание |
| --- | --- |
| `BOT_TOKEN` | Токен от [@BotFather](https://t.me/BotFather) |
| `OPENAI_API_KEY` | Ключ OpenAI (Whisper + LLM) |
| `OPENAI_BASE_URL` | По умолчанию `https://api.openai.com/v1` |
| `LLM_MODEL` | По умолчанию `gpt-4o-mini` |
| `GOOGLE_SPREADSHEET_ID` | ID таблицы (между `/d/` и `/edit` в URL) |
| `GOOGLE_CREDENTIALS_PATH` | Путь к `credentials.json` |
| `GOOGLE_SHEET_NAME` | Имя листа, по умолчанию `Операции` |
| `CURRENCY_SYMBOL` | Символ валюты, по умолчанию `₸` |
| `ADMIN_CHAT_ID` | Ваш Telegram chat id для уведомлений |

### 2. Google Sheets (сервисный аккаунт)

1. Создайте пустую Google Таблицу и скопируйте её **Spreadsheet ID**.
2. В [Google Cloud Console](https://console.cloud.google.com/) создайте проект и включите **Google Sheets API**.
3. *IAM & Admin → Service Accounts → Create* → вкладка **Keys → Add Key → JSON**.
4. Скачанный файл переименуйте в `credentials.json` и положите в корень `cashpulse-sheets-bot/`.
5. Из JSON скопируйте `client_email` и в таблице нажмите **Настройки доступа** → добавьте email с правами **Редактор**.

При первом запуске бот сам запишет заголовки в `A1:H1`, если лист пустой:

`ID заявки | Дата/Время | Username | Имя | Телефон | Выбранная услуга | Сумма | Статус заказа`

### 3. Запуск

```bash
npm run dev      # разработка (tsx watch)
npm run build    # проверка TypeScript
npm start        # production (node dist/index.js)
```

## Как пользоваться

1. `/start` — главное меню.
2. Голос или текст: *«Пришла предоплата 45 000 за заказ от +7 701 555 44 33, минус 12 000 на материалы»* → две строки в таблице (`+45000` и `-12000`) и HTML-карточка с ID.
3. **📊 Баланс за неделю** — поступления, расходы, чистая прибыль.
4. **🔍 Статус по телефону** — поиск заказов/оплат по номеру клиента (нормализация `+7` / `8` / скобок).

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

- `credentials.json` и `.env` уже в `.gitignore` — не коммитьте их.
- Сервисному аккаунту выдавайте доступ только к нужной таблице.
