# CardBoost AI — генератор продающих карточек для маркетплейсов

Telegram-бот для селлеров Wildberries, Ozon и Kaspi: по фото товара и характеристикам генерирует SEO-заголовок, описание и тезисы для инфографики.

**GitHub:** https://github.com/nurimadi84-coder/7-telegram-bots/tree/main/bot_02_cardboost-ai

---

## Для кого и какую боль решает

| | |
|---|---|
| **ЦА** | Селлеры WB / Ozon / Kaspi и менеджеры маркетплейсов |
| **Боль** | Часы на SEO-ключи, описания и тезисы для каждой новой карточки |
| **Киллер-фича** | Одно фото + характеристики → готовая SEO-карточка примерно за 30 секунд |

---

## Как это работает (сценарий селлера)

1. `/start` — выбор площадки (WB / Ozon / Kaspi).
2. Отправка **фото товара**.
3. Ввод характеристик / ключевых слов.
4. Vision-LLM распознаёт товар и генерирует:
   - SEO-заголовок;
   - описание без стоп-слов площадки;
   - 5 коротких тезисов для обложки.
5. Можно править карточку текстом в режиме `editing_card` (история диалога сохраняется).
6. `/new` — начать новый товар; `/limits` — остаток суточных генераций.

---

## Возможности

- Линейный сбор данных: площадка → фото → характеристики
- Итеративные правки с историей диалога
- Антиспам (`ThrottlingMiddleware`, 3 сек) + дневной лимит запросов
- Vision LLM + retry (`tenacity`) + валидация `ProductCardSchema`
- Подробная архитектура — в `SPEC.md` (если есть в папке)

---

## Стек

- Python 3.11+
- aiogram (Telegram)
- OpenAI / OpenRouter Vision-модель
- pydantic / schema-валидация карточки

---

## Быстрый старт

```bash
cd bot_02_cardboost-ai
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env   # или: cp .env.example .env
```

Заполните `BOT_TOKEN` и `OPENAI_API_KEY`, затем:

```bash
python bot.py
```

### Docker

```bash
copy .env.example .env
docker compose up -d --build
```

---

## Команды

| Команда | Описание |
|---------|----------|
| `/start` | Регистрация, сброс FSM и истории, меню площадок |
| `/new` | Новый товар (очистка диалога) |
| `/limits` | Остаток суточных генераций |
| `/help` | Инструкция |
