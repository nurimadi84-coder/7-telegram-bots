# HookFactory — ИИ-сценарист для Reels и Shorts

Telegram Mini App + бот: конфигуратор контент-пакетов (хуки, сценарии, посты) с нативной `MainButton` и карточной подтверждением заказа в чате.

## Структура

```text
hookfactory-miniapp/
├── web/     # Next.js Mini App (App Router + Tailwind + Telegram WebApp SDK)
└── bot/     # grammY-бот: /start → web_app кнопка, обработка web_app_data
```

## 1. Frontend (Mini App)

```powershell
cd web
npm install
npm run dev
```

Откроется `http://localhost:3006` (порт зафиксирован в `package.json`). Для обычного браузера внизу есть резервная кнопка заказа (вне Telegram `MainButton` недоступна).

Сборка:

```powershell
cd web
npm run build
```

## 2. HTTPS-туннель (обязательно для Telegram)

Telegram открывает Mini App **только по HTTPS**. Пробросьте порт **3006**:

```powershell
npx localtunnel --port 3006
```

или:

```powershell
ngrok http 3006
```

или:

```powershell
cloudflared tunnel --url http://localhost:3006
```

Скопируйте выданный `https://…` адрес — это `WEBAPP_URL` (после смены туннеля перезапустите бота).

## 3. Backend (бот)

1. Создайте бота у [@BotFather](https://t.me/BotFather) и получите токен.
2. Скопируйте env-файл и заполните значения:

```powershell
cd bot
copy .env.example .env
```

```env
BOT_TOKEN=123456:ABC...
WEBAPP_URL=https://your-tunnel-url.example
ADMIN_CHAT_ID=123456789
```

`ADMIN_CHAT_ID` опционален: если задан, карточка заказа дублируется админу с контактом клиента.

```powershell
cd bot
npm install
npm run dev
```

Сборка:

```powershell
cd bot
npm run build
```

## 4. Быстрый сценарий теста

1. В первом терминале: `cd web && npm run dev`
2. Во втором: `npx localtunnel --port 3006` (или ngrok / cloudflared)
3. Вставьте HTTPS-URL в `bot/.env` → `WEBAPP_URL=`
4. В третьем терминале: `cd bot && npm run dev`
5. В Telegram (лучше с телефона): `/start` → **🎬 Собрать сценарий (Mini App)** → выберите пакет и опции → нажмите синюю **MainButton** «Заказать сценарий»
6. Бот пришлёт HTML-карточку подтверждения; при настроенном `ADMIN_CHAT_ID` — копию админу

> Важно: `Telegram.WebApp.sendData()` доставляет `web_app_data` боту **только** если Mini App открыт через `KeyboardButton` с `web_app` (кнопка после `/start`), а не через inline-кнопку или прямую ссылку.

## Стек

| Часть | Технологии |
| --- | --- |
| Mini App | Next.js 14 (App Router), React, Tailwind CSS, Telegram WebApp SDK |
| Бот | Node.js, TypeScript, grammY, zod, dotenv |
