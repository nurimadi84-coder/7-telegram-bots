# SnapTutor — Карманный ИИ-репетитор по фото задачи

Telegram-бот с локальным RAG-движком: ученик присылает фото или текст задачи — бот находит методику/формулу в базе знаний и ведёт к решению сократическим методом (шаг + наводящий вопрос), без готового ответа с первого сообщения.

## Стек

- Node.js 20+ / TypeScript (strict)
- [grammY](https://grammy.dev) + session middleware
- OpenAI SDK: `text-embedding-3-small` (эмбеддинги), `gpt-4o-mini` (Vision + ответы)

## Быстрый старт

```bash
cp .env.example .env
# Заполните BOT_TOKEN, OPENAI_API_KEY, ADMIN_CHAT_ID

npm install
npm run dev
```

Продакшен:

```bash
npm run build
npm start
```

## Команды бота

| Команда   | Действие                                      |
|-----------|-----------------------------------------------|
| `/start`  | Приветствие и очистка истории диалога         |
| `/clear`  | Очистка памяти сессии (последние 4 сообщения) |

Под каждым ответом — кнопка **«👤 Позвать человека»**: контекст диалога уходит менеджеру в `ADMIN_CHAT_ID`.

## Структура

```
data/knowledge_base.md   — база знаний (чанки по ##)
data/vectors.json        — кэш эмбеддингов (SHA-256 файла KB)
src/rag/                 — chunker + retriever
src/services/            — фото Telegram + tutor LLM
src/handlers/            — чат и эскалация
```

## Переменные окружения

См. `.env.example`.
