# CardBoost AI

Telegram-бот — генератор и редактор продающих SEO-карточек для Wildberries, Ozon и Kaspi.

## Возможности

- Линейный сбор: площадка → фото → характеристики
- Итеративные правки текстом с историей диалога (`editing_card`)
- Антиспам (`ThrottlingMiddleware`, 3 сек) + дневной лимит запросов
- Vision LLM + `tenacity` retry + валидация `ProductCardSchema`

## Требования

- Python 3.11+
- Токен Telegram-бота
- API-ключ OpenAI / OpenRouter (Vision-модель)

## Локальный запуск

```bash
cd cardboost-ai
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```

Заполните `BOT_TOKEN` и `OPENAI_API_KEY`, затем:

```bash
python bot.py
```

## Docker

```bash
copy .env.example .env
docker compose up -d --build
```

## Команды

| Команда | Описание |
|---------|----------|
| `/start` | Регистрация, сброс FSM и истории, меню площадок |
| `/new` | Новый товар (очистка диалога) |
| `/limits` | Остаток суточных генераций |
| `/help` | Инструкция |

Подробности архитектуры — в `SPEC.md`.
