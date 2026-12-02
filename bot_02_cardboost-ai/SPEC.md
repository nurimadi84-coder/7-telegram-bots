# SPEC.md — Продакшн-архитектура Telegram-бота «CardBoost AI»

> Реализована надежная архитектура на Python 3.11+ (`aiogram 3.13+`) с 4 критическими слоями: (1) устойчивый FSM, (2) история диалога для итеративной доработки, (3) антиспам + дневная квота, (4) защита от сбоев LLM API.

## Целевая структура

См. дерево в репозитории: `handlers/common.py`, `middlewares/throttling.py`, `schemas/card.py`, `database/db.py` (users / generations / dialog_messages), `services/ai_generator.py` (tenacity + история).

## User Flow

```text
[/start или /new]
       │
       ▼
[1. choosing_marketplace] ──(текст/фото вместо кнопки)──► Напоминание нажать кнопку
       │
       ▼
[2. waiting_for_photo] ─────(текст/стикер вместо фото)──► Просьба прислать изображение
       │
       ▼
[3. waiting_for_specs] ─────(кнопка «Только по фото»)─┐
       │                                                │
       ▼                                                ▼
[ThrottlingMiddleware + суточный лимит]
       │
       ▼
[⏳ Анализирую фото... → Vision LLM + retry → ProductCardSchema]
       │
       ▼
[4. editing_card] — правки текстом / Перегенерировать / Новый товар
```

## Команды

| Команда | Действие |
|---------|----------|
| `/start` | Регистрация, сброс FSM + истории, меню площадок |
| `/new` | Сброс FSM + `clear_dialog_history`, новый товар |
| `/limits` | Остаток суточных генераций |
| `/help` | Инструкция по фото, ключам и лимитам WB/Ozon/Kaspi |

## Критерии приемки

- [x] `/start` и `/new` из любого состояния очищают `dialog_messages`
- [x] `ThrottlingMiddleware` на message и callback_query
- [x] `editing_card` — последовательные правки с историей
- [x] Ответ LLM → `ProductCardSchema` + sanitize стоп-слов/лимитов
- [x] При `APITimeoutError` FSM не сбрасывается
