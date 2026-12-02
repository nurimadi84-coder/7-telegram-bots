# BookFlow AI — ИИ-администратор для записи на услуги

Голосовой Telegram-бот: клиент надиктовывает запрос, Whisper расшифровывает речь, GPT подбирает услугу из прайса и свободный слот, бот бронирует запись и напоминает за 2 часа до визита.

## Стек

- Node.js 20+ / TypeScript 5 (strict)
- [grammY](https://grammy.dev) — Telegram Bot API
- OpenAI SDK — Whisper (`whisper-1`) + GPT (`gpt-4o-mini`)
- zod + dotenv — конфиг и валидация

## Быстрый старт

```bash
cp .env.example .env
# заполните BOT_TOKEN и OPENAI_API_KEY

npm install
npm run dev
```

Продакшен:

```bash
npm run build
npm start
```

## Что умеет бот

1. Принимает голосовое сообщение (до 3 минут).
2. Расшифровывает русскую речь через Whisper.
3. Отвечает по прайсу и FAQ клиники.
4. Подбирает и бронирует свободное окно в расписании.
5. Планирует напоминание за 2 часа до визита (есть кнопка тестового напоминания через 10 сек).

## Пример голосового запроса

> «Здравствуйте, сколько стоит комплексная чистка зубов и есть ли свободное окно завтра после 14:00? Меня зовут Алина»

## Переменные окружения

| Переменная         | Описание                                      |
|--------------------|-----------------------------------------------|
| `BOT_TOKEN`        | Токен Telegram-бота                           |
| `OPENAI_API_KEY`   | Ключ OpenAI API                               |
| `OPENAI_BASE_URL`  | Базовый URL API (по умолчанию api.openai.com) |
| `WHISPER_MODEL`    | Модель STT (по умолчанию `whisper-1`)         |
| `LLM_MODEL`        | Модель LLM (по умолчанию `gpt-4o-mini`)       |
| `ADMIN_CHAT_ID`    | Chat ID администратора (опционально)          |

## Структура

```text
src/
├── index.ts
├── config.ts
├── data/knowledgeBase.ts
├── services/
│   ├── telegramFile.ts
│   ├── whisperService.ts
│   ├── llmAdminService.ts
│   └── scheduleService.ts
└── handlers/voiceHandler.ts
```

Расписание и напоминания хранятся в `data/schedule.json` (создаётся автоматически). Интерфейс адаптера готов к подключению Google Calendar API.
