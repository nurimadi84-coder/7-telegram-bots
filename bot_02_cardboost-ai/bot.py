"""CardBoost AI — Telegram bot entry point."""

from __future__ import annotations

import asyncio
import logging
import sys

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import ErrorEvent

from config import get_settings
from database.db import init_db
from handlers import get_root_router
from middlewares.throttling import ThrottlingMiddleware


def setup_logging() -> None:
    """Configure root logger for console output."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        stream=sys.stdout,
    )
    logging.getLogger("aiogram").setLevel(logging.INFO)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("openai").setLevel(logging.WARNING)


async def main() -> None:
    """Initialize DB, middleware, routers and start long polling."""
    setup_logging()
    logger = logging.getLogger(__name__)

    settings = get_settings()
    bot = Bot(
        token=settings.bot_token,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    dp = Dispatcher()
    dp.startup.register(init_db)

    throttling = ThrottlingMiddleware()
    dp.message.middleware(throttling)
    dp.callback_query.middleware(throttling)

    dp.include_router(get_root_router())

    @dp.errors()
    async def _on_error(event: ErrorEvent) -> bool:
        logger.exception("Unhandled update error: %s", event.exception)
        update = event.update
        try:
            if update.callback_query:
                await update.callback_query.answer(
                    "Произошла ошибка, попробуйте /start",
                    show_alert=True,
                )
            elif update.message:
                await bot.send_message(
                    update.message.chat.id,
                    "⚠️ Произошла ошибка. Попробуйте ещё раз или нажмите /start.",
                )
        except Exception:
            logger.exception("Failed to notify user about error")
        return True

    logger.info("CardBoost AI starting…")
    try:
        await dp.start_polling(bot)
    finally:
        await bot.session.close()
        logger.info("CardBoost AI stopped.")


if __name__ == "__main__":
    asyncio.run(main())
