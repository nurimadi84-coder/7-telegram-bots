# Docker — 7 Telegram Bots

```powershell
cd "e:\7 telegram bots"
.\scripts\docker-up.ps1
```

Или напрямую:

```powershell
docker compose up --build -d
```

Остановить:

```powershell
docker compose down
```

## Сервисы

| Контейнер | Проект | Порт |
|---|---|---|
| `tg-bot-01-bookflow` | BookFlow | polling |
| `tg-bot-02-cardboost` | CardBoost | polling |
| `tg-bot-03-cashpulse` | CashPulse | polling |
| `tg-bot-04-hookfactory` | HookFactory bot | polling |
| `tg-bot-04-hookfactory-web` | HookFactory Mini App (nginx) | http://localhost:3006 |
| `tg-bot-05-smetavoice` | SmetaVoice | polling |
| `tg-bot-06-snaptutor` | SnapTutor | polling |

## Важно

- Нужны локальные `.env` в каждом проекте (и `bot_03.../credentials.json` для Sheets).
- Не запускай те же боты локально (`npm run dev`) параллельно с Docker — Telegram даст 409 Conflict.
- HookFactory Mini App для Telegram нужен **HTTPS-туннель** на порт `3006`, URL — в `bot_04.../bot/.env` → `WEBAPP_URL`.

## Логи

```powershell
docker compose logs -f snaptutor
docker compose ps
```
