# SmetaVoice — Lead Bot

Telegram-бот «SmetaVoice — Голосовой сметчик для мастеров и производств».

Знакомит с услугами и тарифами, собирает заявку (Имя → Телефон → Комментарий) и отправляет карточку лида менеджеру.

## Стек

- Node.js 20+
- TypeScript 5+ (`strict`)
- [grammY](https://grammy.dev/) + session FSM
- dotenv + zod

## Быстрый старт

1. Скопируйте переменные окружения:

```bash
cp .env.example .env
```

2. Заполните `.env`:

```env
BOT_TOKEN=123456:ABC-DEF...
TELEGRAM_ADMIN_CHAT_ID=-1001234567890
```

`TELEGRAM_ADMIN_CHAT_ID` — ID чата или канала, куда бот отправит карточку заявки. Бот должен быть добавлен в этот чат (для канала — как администратор).

3. Установите зависимости и запустите в режиме разработки:

```bash
npm install
npm run dev
```

## Продакшн

```bash
npm run build
npm start
```

## Команды бота

| Команда / действие | Результат |
| --- | --- |
| `/start` | Приветствие SmetaVoice + главное меню |
| Каталог / Услуги, Цены, О компании | Информационные разделы |
| Оставить заявку | FSM: имя → телефон → комментарий → уведомление менеджеру |

## Структура

```text
src/
├── index.ts
├── config.ts
├── types/session.ts
├── data/content.ts
├── keyboards/menus.ts
├── handlers/menu.ts
├── handlers/leadFsm.ts
└── services/notifier.ts
```
