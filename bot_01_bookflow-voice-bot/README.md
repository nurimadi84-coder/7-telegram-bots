# BookFlow AI — ИИ-администратор для записи на услуги

Голосовой Telegram-бот для салонов, клиник, автосервисов и репетиторов: клиент говорит запрос голосом — бот понимает услугу, отвечает по прайсу, бронирует слот и напоминает о визите.

**GitHub:** https://github.com/nurimadi84-coder/7-telegram-bots/tree/main/bot_01_bookflow-voice-bot

---

## Для кого и какую боль решает

| | |
|---|---|
| **ЦА** | Салоны красоты, стоматологии, автосервисы, репетиторы, частные клиники |
| **Боль** | Администраторы медленно отвечают на «сколько стоит / есть ли окно» — клиенты уходят |
| **Киллер-фича** | Голос → Whisper → GPT по прайсу/FAQ → свободный слот → бронь + напоминание за 2 часа |

---

## Как это работает (сценарий клиента)

1. Клиент отправляет **голосовое** (до ~3 минут) или текстовый запрос.
2. Whisper расшифровывает русскую речь.
3. LLM сверяется с прайсом и FAQ клиники, предлагает услугу и цену.
4. Бот подбирает свободное окно в расписании и **бронирует** запись.
5. За 2 часа до визита уходит напоминание (есть тестовая кнопка «через 10 сек»).

**Пример запроса:**  
> «Здравствуйте, сколько стоит комплексная чистка зубов и есть ли окно завтра после 14:00? Меня зовут Алина»

---

## Стек

- Node.js 20+ / TypeScript 5 (`strict`)
- [grammY](https://grammy.dev) — Telegram Bot API
- OpenAI SDK — Whisper (`whisper-1`) + GPT (`gpt-4o-mini`)
- zod + dotenv — конфиг и валидация

---

## Быстрый старт

```bash
cd bot_01_bookflow-voice-bot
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

---

## Переменные окружения

| Переменная | Описание |
|---|---|
| `BOT_TOKEN` | Токен Telegram-бота |
| `OPENAI_API_KEY` | Ключ OpenAI API |
| `OPENAI_BASE_URL` | Базовый URL API (по умолчанию api.openai.com) |
| `WHISPER_MODEL` | Модель STT (по умолчанию `whisper-1`) |
| `LLM_MODEL` | Модель LLM (по умолчанию `gpt-4o-mini`) |
| `ADMIN_CHAT_ID` | Chat ID администратора (опционально) |

---

## Структура

```text
src/
├── index.ts
├── config.ts
├── data/knowledgeBase.ts      # прайс и FAQ
├── services/
│   ├── telegramFile.ts
│   ├── whisperService.ts
│   ├── llmAdminService.ts
│   └── scheduleService.ts     # слоты + напоминания
└── handlers/voiceHandler.ts
```

Расписание хранится в `data/schedule.json` (создаётся автоматически). Адаптер готов к подключению Google Calendar API.
