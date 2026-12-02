# Независимый аудит Telegram Mini App — HookFactory

| Поле | Значение |
| --- | --- |
| **Дата** | 2026-11-30 |
| **Объект** | `e:\7 telegram bots\hookfactory-miniapp` |
| **Фокус** | Web Mini App (`web/src/`) + связка с ботом (`bot/src/`) через `web_app_data` / Menu Button |
| **Метод** | Повторное чтение актуального исходного кода; выводы только из кода. README / CHECKLIST_REPORT — вторичный контекст, не источник вердиктов |
| **Изменения кода** | Не вносились (только этот отчёт) |

---

## 1. Scope

Проверено:

- `web/src/app/layout.tsx` — viewport, sync-скрипт SDK
- `web/src/app/page.tsx` — UI, MainButton, fallback CTA, `sendData`
- `web/src/app/globals.css` — safe-area, clearance под MainButton
- `web/src/hooks/useTelegramWebApp.ts` — `ready` / `expand`, layout CSS vars, детекция Telegram
- `web/src/types/telegram.ts` — типы SDK / payload
- `bot/src/index.ts` — Keyboard `web_app`, Menu Button, `message:web_app_data`
- `bot/src/config.ts` — `WEBAPP_URL` HTTPS

Вне scope: деплой, E2E на устройстве, содержимое каталога пакетов.

---

## 2. Method

1. Прочитаны перечисленные файлы целиком (актуальная версия на диске).
2. Прослежены цепочки: загрузка SDK → init → layout insets → CTA → `sendData` → бот.
3. Для каждого из трёх аудиторских вопросов вынесен статус и severity.
4. Связанные UX/security-риски отмечены только если они напрямую относятся к Mini App chrome / init / отправке заказа.

Шкала статусов:

| Маркер | Смысл |
| --- | --- |
| ✅ | Требование выполнено / риск закрыт в коде |
| ⚠️ | Частично / краевой случай / избыточность без критичного полома |
| ❌ | Явный дефект или отсутствие защиты по проверяемому пункту |

---

## 3. Findings

### 3.1. Перекрывает ли native MainButton (или нижний chrome Telegram) контент?

**Вердикт по вопросу: ✅ в целом нет перекрытия** — под низ заложен запас; на новых клиентах возможен **избыточный** (не недостаточный) нижний отступ.

#### ✅ `viewport-fit: cover` задан

`layout.tsx` экспортирует Next.js `viewport` с `viewportFit: "cover"`, что нужно для корректной работы `env(safe-area-inset-*)` и полноэкранного WebView:

```10:16:web/src/app/layout.tsx
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};
```

#### ✅ CSS-переменные safe-area / content-safe-area синхронизируются из SDK

Хук пишет `--tg-safe-area-inset-*` и `--tg-content-safe-area-inset-*` из `safeAreaInset` / `contentSafeAreaInset`, плюс `--tg-viewport-stable-height`, и подписывается на `viewportChanged` / `safeAreaChanged` / `contentSafeAreaChanged`:

```21:41:web/src/hooks/useTelegramWebApp.ts
function syncTelegramLayoutVars(webApp: TelegramWebApp) {
  document.documentElement.style.setProperty(
    "--tg-viewport-stable-height",
    `${webApp.viewportStableHeight}px`,
  );
  // ... safeAreaInset → --tg-safe-area-inset-*
  // ... contentSafeAreaInset → --tg-content-safe-area-inset-*
}
```

В `globals.css` заданы fallback’и через `env(safe-area-inset-*)` до прихода SDK.

#### ✅ Нижний padding оболочки учитывает MainButton + insets

```48:63:web/src/app/globals.css
.app-shell {
  min-height: var(--tg-viewport-stable-height, 100vh);
  /* ... */
  padding-top: calc(
    1.25rem + var(--tg-safe-area-inset-top, 0px) +
      var(--tg-content-safe-area-inset-top, 0px)
  );
  padding-bottom: calc(
    var(--main-button-clearance) + var(--tg-safe-area-inset-bottom, 0px) +
      var(--tg-content-safe-area-inset-bottom, 0px)
  );
  /* ... */
}
```

`--main-button-clearance: 5.5rem` (~88px) покрывает типичную высоту MainButton (~48–60px) с запасом. Итог и нижние секции не «прячутся» под chrome при штатном сценарии.

#### ⚠️ Возможный double-count нижнего inset на Mini Apps v8+

На клиентах, где `contentSafeAreaInset.bottom` уже отражает зону MainButton / нижней панели Telegram, формула всё равно **добавляет** фиксированные `5.5rem`. Это сдвигает контент вверх сильнее, чем нужно (лишний «воздух»), но **не** создаёт overlap.

| Severity | Medium (UX), не blocker |
| --- | --- |
| Риск | Избыточный bottom padding |
| Перекрытие контента | Не ожидается |

**Итог Q1:** защита от overlap реализована осознанно (viewport-fit + sync insets + clearance). Критичного «контент под кнопкой» по коду нет.

---

### 3.2. Корректны ли `WebApp.ready()` и `WebApp.expand()`? Гонки со скриптом / fullscreen?

**Вердикт по вопросу: ✅ вызовы корректны и защищены от гонки загрузки SDK; fullscreen API не конфликтует.**

#### ✅ Sync-скрипт в SSR HTML до гидрации

```25:32:web/src/app/layout.tsx
<head>
  {/*
    Sync script in the SSR HTML so Telegram WebView has
    window.Telegram.WebApp before React hydrates the client hook.
  */}
  {/* eslint-disable-next-line @next/next/no-sync-scripts */}
  <script src="https://telegram.org/js/telegram-web-app.js" />
</head>
```

Скрипт без `async`/`defer` — парсер ждёт SDK до body, что снижает шанс «хук раньше WebApp».

#### ✅ `ready()` + `expand()` один раз при bind

```94:100:web/src/hooks/useTelegramWebApp.ts
const bind = (app: TelegramWebApp) => {
  if (cancelled || bound) return;
  bound = true;
  webApp = app;
  app.ready();
  app.expand();
  syncTelegramLayoutVars(app);
```

- `bound` предотвращает повторные `ready`/`expand`.
- `expand()` — правильный путь к максимальной доступной высоте классического Mini App (не `requestFullscreen`).

#### ✅ Доп. защита от поздней инъекции SDK

- `ensureTelegramScript()`: событие `telegram-web-app-ready` / `load` на script.
- Поллинг `tryInit` до ~50×100 ms (~5 с), если WebView отдаёт SDK после first paint.
- Cleanup: timers, listeners, `offEvent`.

#### ✅ Нет гонки с fullscreen API

В типах и вызовах нет `requestFullscreen` / `exitFullscreen` / `disableVerticalSwipes`. Высота опирается на `expand()` + `viewportStableHeight` — согласованная модель.

#### ⚠️ Эвристика `isTelegram` шире, чем «есть initData»

```107:109:web/src/hooks/useTelegramWebApp.ts
const hasInit = Boolean(app.initData);
const hasUser = Boolean(app.initDataUnsafe?.user);
setIsTelegram(hasInit || hasUser || app.platform !== "unknown");
```

Комментарий в `page.tsx` говорит про «non-empty initData», а MainButton фактически включается по `isTelegram`. В обычном браузере SDK обычно даёт `platform === "unknown"` → fallback CTA. В реальном WebView с пустым `initData`, но известной platform, MainButton может показаться раньше/шире, чем строгая проверка `initData`.

| Severity | Low–Medium |
| --- | --- |
| Влияние на expand/ready | Нет |
| Влияние на CTA | Возможно |

**Итог Q2:** init sequence корректна; гонка со скриптом закрыта sync + poll; fullscreen не мешает.

---

### 3.3. Что видит пользователь в обычном браузере вне Telegram?

**Вердикт по вопросу: ✅ осмысленный preview с явным fallback и без native MainButton.**

Наблюдаемое поведение по коду:

| Элемент | Вне Telegram |
| --- | --- |
| Тема | Тёмные fallback’и (`#0f172a` / `#1e293b` / indigo button) из `:root` |
| Конфигуратор | Полностью работает (пакеты, опции, тон, тема, итог) |
| Приветствие | «Откройте через кнопку бота, чтобы подтянуть профиль Telegram.» |
| Native MainButton | Не управляется (`!isTelegram` → early return в `useEffect`) |
| CTA | Fixed `.main-fallback` внизу экрана |
| Submit | `console.log` + `alert` с текстом открыть Mini App через бота; заказ **не** уходит боту |

Фрагмент fallback:

```300:311:web/src/app/page.tsx
{!isTelegram && (
  <button
    type="button"
    disabled={submitting}
    onClick={handleOrderSubmit}
    className="main-fallback pressable select-none fixed left-4 right-4 z-50 ..."
  >
    ...
  </button>
)}
```

И ветка без `initData`:

```85:97:web/src/app/page.tsx
if (tg?.initData) {
  tg.MainButton.showProgress(false);
  tg.MainButton.disable();
  tg.sendData(data);
  return;
}
console.log("HookFactory order (browser preview):", payload);
alert(
  `Заказ ${payload.orderId} на ${formatPrice(payload.totalPrice)} сформирован.\nОткройте Mini App через бота, чтобы отправить заказ.`,
);
```

`.main-fallback` учитывает `safe-area-inset-bottom`; `.app-shell` сохраняет `--main-button-clearance`, так что контент не уезжает под fixed-кнопку.

#### ✅ Нет двойного CTA в штатном браузере

MainButton-эффект и fallback взаимно исключаются через `isTelegram`.

**Итог Q3:** вне Telegram — рабочий демо-конфигуратор + понятный отказ от реальной отправки.

---

## 4. Related issues (UX / security, связанные с chrome / init / отправкой)

### ⚠️ Menu Button открывает Mini App, но `sendData` доставляет заказ только с Keyboard `web_app`

Бот ставит Menu Button `web_app` и сам комментирует ограничение Telegram:

```162:170:bot/src/index.ts
// Menu Button (чеклист): быстрый вход в Mini App из меню чата.
// sendData() при этом всё равно требует запуск через Keyboard web_app (/start).
await bot.api.setChatMenuButton({
  menu_button: {
    type: "web_app",
    text: "Сценарий",
    web_app: { url: config.WEBAPP_URL },
  },
});
```

Keyboard после `/start` — корректный путь для `web_app_data`. Пользователь, зашедший только через «Сценарий» в меню, может нажать MainButton и **не** получить карточку в чате (платформенное ограничение).

| Severity | High (продуктовый UX) |
| --- | --- |

### ⚠️ После `sendData` при «незакрывающем» сценарии MainButton может зависнуть в progress

При наличии `initData` код включает progress/disable и **не** сбрасывает состояние (расчёт на закрытие WebView). Если клиент не закрыл приложение (типичный риск для Menu Button / atypical launch), кнопка остаётся disabled + progress.

| Severity | Medium |
| --- | --- |

### ⚠️ Расхождение комментария и гейта MainButton vs `initData`

- UI MainButton: `if (!tg \|\| !isTelegram)`.
- Реальная отправка: `if (tg?.initData)`.
- Комментарий утверждает гейт по initData, код — по более широкому `isTelegram`.

В браузере обычно безопасно; в краевых WebView-состояниях возможен MainButton без успешного `sendData` → уход в `alert` (если initData пуст) или «тихий» провал платформы.

| Severity | Low–Medium |
| --- | --- |

### ✅ Payload компактный; бот валидирует Zod’ом

Тип помечен `≤ 4096 bytes`; бот парсит JSON и гоняет через `orderSchema` перед ответом. Транспорт `message:web_app_data` приходит от Telegram после Keyboard launch — отдельная HMAC-проверка `initData` на сервере для этого канала не обязательна, но **доверие к полям заказа** (цены, итого) полностью на клиенте.

### ⚠️ Клиент сам считает `totalPrice` — бот не пересчитывает каталог

Админ/чат получают цифры из JSON пользователя. Для демо-конфигуратора приемлемо; для оплаты — нет.

| Severity | Medium (если появятся реальные платежи) |
| --- | --- |

### ✅ Двойного CTA в Telegram-пути нет

Внутри Telegram рендерится только native MainButton; HTML fallback скрыт.

---

## 5. Summary table

| # | Тема | Статус | Severity | Краткий вывод |
| --- | --- | --- | --- | --- |
| Q1a | `viewport-fit: cover` | ✅ | — | Задано в `layout.tsx` |
| Q1b | Sync safe / content-safe area | ✅ | — | Хук + CSS vars + события |
| Q1c | Clearance под MainButton | ✅ | — | `5.5rem` + insets; overlap не ожидается |
| Q1d | Double-count bottom inset (v8+) | ⚠️ | Medium | Лишний padding, не перекрытие |
| Q2a | Sync SDK до гидрации | ✅ | — | Sync `<script>` в `<head>` |
| Q2b | `ready()` + `expand()` | ✅ | — | Один bind, без fullscreen API |
| Q2c | Гонка загрузки SDK | ✅ | — | Event + poll ~5 с + cleanup |
| Q2d | Эвристика `isTelegram` | ⚠️ | Low–Med | Шире, чем `initData` |
| Q3a | Preview в обычном браузере | ✅ | — | Полный UI + alert + console |
| Q3b | Fallback CTA / нет MainButton | ✅ | — | Взаимоисключение с Telegram-путём |
| R1 | Menu Button vs `sendData` | ⚠️ | High | Заказ может не дойти |
| R2 | Зависший MainButton progress | ⚠️ | Medium | Нет reset при незакрытии |
| R3 | Цены только с клиента | ⚠️ | Medium | Нет серверного пересчёта |
| R4 | Zod + Keyboard web_app path | ✅ | — | Валидный happy-path в боте |

**Счётчик маркеров в таблице:** ✅ **9** · ⚠️ **5** · ❌ **0**

---

## 6. Recommendations

1. **Нижний inset:** на клиентах с ненулевым `contentSafeAreaInset.bottom` использовать его как основной clearance; `--main-button-clearance` — только fallback, когда content-bottom ≈ 0.
2. **Строже гейтить MainButton:** `Boolean(tg?.initData)` (как в комментарии и в ветке `sendData`), чтобы не показывать native button в сомнительных состояниях.
3. **Menu Button UX:** в UI при запуске не с Keyboard (нет рабочего канала `sendData`) — предупреждение / копирование заказа / инструкция открыть кнопку после `/start`; либо убрать Menu Button `web_app`, либо перейти на схему с backend + `answerWebAppQuery` / deep-link.
4. **Progress reset:** таймаут или `hideProgress`/`enable`, если WebView не закрылся после `sendData`.
5. **Перед оплатой:** пересчитывать сумму на боте по каталогу; не доверять `totalPrice` из клиента.
6. **Ручная проверка на телефоне:** Keyboard launch → scroll до низа → визуально убедиться, что «Итого» и последние карточки не заходят под MainButton; отдельно — Menu Button launch и факт (не)доставки `web_app_data`.

---

## 7. Overall verdict

Мини-приложение **корректно готовит viewport и высоту** (`viewport-fit`, `ready`/`expand`, sync insets) и **не выглядит уязвимым к перекрытию контента MainButton** по текущему CSS. Вне Telegram пользователь получает **понятный preview** с fallback-кнопкой. Критичных ❌ по трём аудиторским вопросам нет; главные остаточные риски — **продуктовое ограничение Menu Button + `sendData`**, возможный **избыточный bottom padding** на новых клиентах и **доверие к клиентским ценам**.
)
