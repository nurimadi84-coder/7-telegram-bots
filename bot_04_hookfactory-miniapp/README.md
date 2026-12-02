# HookFactory — ИИ-сценарист для Reels и Shorts

Telegram Mini App + бот: эксперт собирает контент-пакет (хуки, сценарий, пост) в удобном UI, нажимает MainButton — заказ подтверждается карточкой в чате.

**GitHub:** https://github.com/nurimadi84-coder/7-telegram-bots/tree/main/bot_04_hookfactory-miniapp

---

## Для кого и какую боль решает

| | |
|---|---|
| **ЦА** | Эксперты, блогеры, продюсеры онлайн-школ, SMM |
| **Боль** | Сложно удержать внимание в первые 3 секунды; долго адаптировать одну идею под площадки |
| **Киллер-фича** | Mini App-конфигуратор пакета + `web_app_data` → HTML-карточка заказа боту (и админу) |

---

## Как это работает

1. Клиент жмёт `/start` → кнопка **«🎬 Собрать сценарий (Mini App)»**.
2. В Mini App выбирает пакет и опции (хуки / сценарий / пост).
3. Нажимает синюю **MainButton** «Заказать сценарий».
4. Telegram передаёт `web_app_data` боту.
5. Бот отвечает HTML-карточкой подтверждения; при `ADMIN_CHAT_ID` — копия менеджеру.

> Важно: `Telegram.WebApp.sendData()` работает только если Mini App открыт через `KeyboardButton` с `web_app` (кнопка после `/start`), а не через inline-кнопку или прямую ссылку.

---

## Структура проекта

```text
bot_04_hookfactory-miniapp/
├── web/     # Next.js Mini App (App Router + Tailwind + Telegram WebApp SDK)
└── bot/     # grammY-бот: /start → web_app кнопка, обработка web_app_data
```

---

## Стек

| Часть | Технологии |
| --- | --- |
| Mini App | Next.js 14 (App Router), React, Tailwind CSS, Telegram WebApp SDK |
| Бот | Node.js, TypeScript, grammY, zod, dotenv |

---

## Быстрый старт

### 1. Frontend (Mini App)

```powershell
cd bot_04_hookfactory-miniapp/web
npm install
npm run dev
```

Откроется `http://localhost:3006`. В браузере без Telegram есть резервная кнопка заказа.

### 2. HTTPS-туннель (обязательно для Telegram)

```powershell
npx localtunnel --port 3006
# или: ngrok http 3006
# или: cloudflared tunnel --url http://localhost:3006
```

Скопируйте `https://…` → это `WEBAPP_URL`.

### 3. Backend (бот)

```powershell
cd bot_04_hookfactory-miniapp/bot
copy .env.example .env
```

```env
BOT_TOKEN=123456:ABC...
WEBAPP_URL=https://your-tunnel-url.example
ADMIN_CHAT_ID=123456789
```

```powershell
npm install
npm run dev
```

### 4. Сценарий теста

1. `web` → `npm run dev`
2. Туннель на порт 3006 → URL в `bot/.env`
3. `bot` → `npm run dev`
4. В Telegram: `/start` → Mini App → MainButton «Заказать сценарий»
