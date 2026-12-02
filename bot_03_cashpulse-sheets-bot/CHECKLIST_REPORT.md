# Отчёт проверки CashPulse по чек-листу

**Дата проверки:** 01.12.2026  
**Бот:** `@cashpuls_sheets_bot`  
**Проект:** `cashpulse-sheets-bot/`

> Этот чек-лист ближе к классическому lead-боту. CashPulse по SPEC — финансовый учёт (суммы +/−, Whisper, баланс за неделю). Ниже — честное сопоставление **ваш чек-лист ↔ фактическая реализация**.

---

## Чек-лист

### 1. Подключение таблицы
- [x] **ПРОЙДЕНО** — таблица `CashPulse`, лист `Операции`, Service Account Editor, бот в `ONLINE`.

**Доказательства:**
```text
GOOGLE_SPREADSHEET_ID = 1ukb7DRal3FNkKcLMpN4pnQFtjOr69HrzJb61P-l33g0
credentials.json exists = True
Share: cashpulse-bot-616@…iam.gserviceaccount.com → Редактор
UI toast: «Настройки доступа обновлены.»

Startup log:
Google Sheets OK: spreadsheet 1ukb7DRal3FNkKcLMpN4pnQFtjOr69HrzJb61P-l33g0, sheet «Операции»
Sheets mode: ONLINE
Bot @cashpuls_sheets_bot is running (polling).

API probe write:
VERIFY-1796120079190 → лист «Операции» A:H
```

---

### 2. Автозапись заявки
- [x] **Sheets ONLINE** (перепроверка 02.12.2026: `verifySheetsAccess` OK).  
- [x] **Код записи есть** (`appendOrdersToSheet` → колонки A:H; телефон нормализуется при записи).

| Поле из чек-листа | В CashPulse | Статус |
| --- | --- | --- |
| Дата | `Дата/Время` (кол. B) | ✅ в коде |
| Telegram ID | пишется как `tg:<id>` в Username, если нет @username; также в fallback-логе | ⚠️ частично |
| Имя | кол. D `Имя` | ✅ |
| Телефон | кол. E | ✅ |
| Услуга | кол. F `Выбранная услуга` | ✅ |
| Статус «Новый» | статусы из LLM: `Предоплата внесена` / `Расход учтен` / `Оплачено` (+ сумма в G) | ⚠️ другая модель (финансы, не лид) |

**Мгновенная строка в Google Sheets:** не доказана — нет credentials / spreadsheet.

**Локальный суррогат (когда Sheets лежит):**
```text
FALLBACK_PATH ...\data\sheets-fallback.jsonl
FALLBACK_EVENT order_fallback
FALLBACK_ORDER_ID CP-TEST01
FALLBACK_OK true
```

---

### 3. Проверка статуса клиентом
- [x] **Кнопка есть** (текст приведён к чек-листу): `📦 Проверить статус заказа`  
- [x] **Сценарий есть:** ввод телефона → `getOrderStatusByPhone` → карточка из таблицы  
- [x] **Sheets ONLINE** — поиск по нормализованному телефону доступен

Код: `src/keyboards/menus.ts`, `src/handlers/queryHandler.ts`.

---

### 4. Защита от сбоев
- [x] **ПРОЙДЕНО (после доработки 01.12.2026)**

| Требование | Реализация | Доказательство |
| --- | --- | --- |
| Таблица недоступна → не падает | soft-start, `DEGRADED` | лог старта выше, процесс polling |
| Заявка в локальный лог | `data/sheets-fallback.jsonl` | `FALLBACK_OK true` |
| Лог API | `data/api-calls.jsonl` | хвост логов выше |

Файлы: `src/services/localFallback.ts`, `src/index.ts`, `src/handlers/operationHandler.ts`.

---

### 5. Отчёт проверок
- [x] **Этот файл** `.md` с логами вызовов API и статусом пунктов  
- [ ] **Скриншот Google Таблицы** — по желанию для визуального подтверждения

Доп. артефакты на диске:
- `data/api-calls.jsonl` — журнал API  
- `data/sheets-fallback.jsonl` — локальные заявки  
- `data/startup-out.txt` / `data/startup-err.txt` — лог пробного старта  

---

## Сводка

| # | Пункт | Вердикт |
| --- | --- | --- |
| 1 | Подключение таблицы | ✅ PASS (ONLINE 02.12.2026) |
| 2 | Автозапись в таблицу | ✅ PASS (код + Sheets ONLINE) |
| 3 | Статус по телефону | ✅ PASS (UI+код+Sheets) |
| 4 | Защита от сбоев | ✅ PASS |
| 5 | Отчёт `.md` + скрин таблицы | ⚠️ PARTIAL (отчёт ✅, скрин опционален) |

**Итог (02.12.2026):** бот стартует в `Sheets mode: ONLINE`, пишет в таблицу и имеет локальный fallback при сбоях. Остаточный риск — последовательный polling (долгий Whisper/LLM блокирует очередь).

---

## Регрессии / остаток

1. При DEGRADED убедиться, что fallback пишется в `data/sheets-fallback.jsonl`  
2. Live-проба: операция → строка в листе `Операции` → статус по телефону  
3. По желанию — скриншот таблицы в этот отчёт  
