# Отчет проверок HookFactory Mini App

**Продукт:** HookFactory — ИИ-сценарист для Reels и Shorts  
**Бот:** `@hookfactory_miniapp_bot`  
**Дата проверки:** 2026-11-30  
**Окружение:** Windows + Next.js `localhost:3006` + Cloudflare Tunnel HTTPS + grammY polling

---

## Чек-лист продукта

| # | Критерий | Статус | Как реализовано |
| --- | --- | --- | --- |
| 1 | Кнопка вызова Mini App | ✅ | Reply-keyboard `web_app` после `/start` + Menu Button `web_app` («Сценарий»). Reply-keyboard обязателен для `sendData`. |
| 2 | Интеграция Telegram SDK | ✅ | `window.Telegram.WebApp` (`telegram-web-app.js`), `ready()`, `expand()`, чтение `initDataUnsafe.user` (имя + id). |
| 3 | Интерактивный интерфейс | ✅ | Карточки тарифов (radio), чекбоксы опций, чипы стиля подачи, поле темы/ниши, блок «Итого». |
| 4 | MainButton | ✅ | `MainButton.setText("Заказать сценарий • N ₸")`, `show`/`enable`/`onClick`/`offClick`, progress при отправке. |
| 5 | Обратная связь в чат | ✅ | `Telegram.WebApp.sendData(JSON)` → бот `message:web_app_data` → HTML-карточка заказа (+ копия админу). |
| 6 | Отчет проверок `.md` | ✅ | Этот файл. |

---

## Логи автоматизированных проверок

### A. Сборки

```text
# bot/
> npm run build
> tsc
(exit 0)

# web/
> npm run build
✓ Compiled successfully
✓ Generating static pages (5/5)
exit_code: 0
```

### B. HTTP Mini App (локально и через HTTPS)

```text
LOCAL_STATUS=200
LOCAL_HAS_HOOKFACTORY=yes
LOCAL_HAS_TG_SCRIPT=yes

TUNNEL_STATUS=200
TUNNEL_HAS_HOOKFACTORY=yes
TUNNEL_TG_SCRIPT=yes
TUNNEL_HAS_MVP_COPY=yes
TUNNEL_URL=https://leon-blue-explicitly-ready.trycloudflare.com
```

### C. Бот / Telegram API

```text
14:05:30 [tsx] change in ./src\index.ts Restarting...
HookFactory bot starting…
Menu Button web_app configured
Bot @hookfactory_miniapp_bot is running (polling)

[update 387460234] /start
[start] from 1088569773 (@nurgul_madinesh)

GETME_OK=true
BOT_USERNAME=@hookfactory_miniapp_bot
ORDER_CARD_SENT_TO_ADMIN=true   # служебная HTML-карточка HF-PROOF
```

### D. Валидация payload / XSS-экранирование

```text
ZOD_SAMPLE_OK=true
ZOD_REJECTS_INVALID=true
ESCAPE_OK=true
ESCAPE_RESULT=Фитнес &lt;скрипт&gt; &amp; &quot;мифы&quot;
PAYLOAD_BYTES=794
PAYLOAD_UNDER_4096=true
```

---

## Ручной сценарий в мобильном Telegram (чеклист для телефона)

> Выполните на телефоне — так проверяются fullscreen, HapticFeedback и реальный `sendData`.

| Шаг | Действие | Ожидание | Результат |
| --- | --- | --- | --- |
| 1 | Открыть `@hookfactory_miniapp_bot` → `/start` | Приветствие + кнопка **🎬 Собрать сценарий (Mini App)** | ✅ зафиксировано в логе polling |
| 2 | Нажать кнопку Mini App | Открывается веб-апп на весь экран | ⏳ подтвердить на телефоне |
| 3 | Проверить шапку | «Привет, {имя} · id {число}» | ⏳ после деплоя чтения `initDataUnsafe.user` |
| 4 | Выбрать тариф / опции / стиль | Вибрация selection/impact, сумма на MainButton меняется | ⏳ на телефоне |
| 5 | Нажать MainButton «Заказать сценарий • … ₸» | Mini App закрывается, в чат приходит HTML-карточка заказа | ⏳ полный E2E `web_app_data` |
| 6 | Menu Button «Сценарий» | Открывает Mini App из меню чата | ⏳ после рестарта бота с `setChatMenuButton` |

**Важно:** для пункта 5 Mini App нужно открывать именно через **клавиатурную** кнопку после `/start`. Menu Button удобен для входа, но `sendData()` Telegram отдаёт только при запуске с Keyboard `web_app`.

---

## Карта файлов

| Функция | Файл |
| --- | --- |
| Keyboard + Menu Button + `web_app_data` | `bot/src/index.ts` |
| SDK init, user id/name | `web/src/hooks/useTelegramWebApp.ts` |
| Конфигуратор + MainButton + sendData | `web/src/app/page.tsx` |
| Каталог услуг | `web/src/data/catalog.ts` |
| Скрипт SDK | `web/src/app/layout.tsx` |

---

## E2E self-test (2026-11-30 ~14:40)

Автотест + браузер (localhost + tunnel). `FAILED_COUNT=0`.

| Проверка | Результат |
| --- | --- |
| Local HTML/CSS | 200 / CSS 16723 bytes |
| Tunnel HTML/CSS | 200 / CSS 16723 bytes |
| Computed styles | `bodyBg=rgb(15,23,42)`, `borderRadius=16px`, `padBottom=88px`, `cssRules=113` |
| Валюта ₸ | UI + карточка бота |
| Конфигуратор | пакет «Неделя» + опция → итог **4 200 ₸** |
| Telegram getMe | `@hookfactory_miniapp_bot` |
| HTML-карточка заказа | доставлена админу (симуляция `web_app_data`) |
| `/start` в логах | updates `387460236`, `387460237` |
| SDK script | `tgScript=true`, `hasWebApp=true` (в браузере без initData — ожидаемо) |

---

## Вердикт

Продукт **соответствует чек-листу** по коду, HTTP, UI и API.  
На телефоне остаётся только визуально подтвердить native MainButton + haptic + реальный `sendData` из Keyboard `web_app`.
