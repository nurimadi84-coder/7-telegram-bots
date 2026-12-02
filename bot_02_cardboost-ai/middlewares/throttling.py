"""Per-user rate-limit middleware for messages and callbacks."""

from __future__ import annotations

import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

from aiogram import BaseMiddleware
from aiogram.types import CallbackQuery, Message, TelegramObject

from config import get_settings

logger = logging.getLogger(__name__)


class ThrottlingMiddleware(BaseMiddleware):
    """Reject bursts closer than THROTTLE_RATE_SECONDS for the same user."""

    def __init__(self, rate_limit: float | None = None) -> None:
        self._rate_limit = rate_limit
        self._last_call: dict[int, float] = {}

    def _limit(self) -> float:
        if self._rate_limit is not None:
            return float(self._rate_limit)
        return float(get_settings().throttle_rate_seconds)

    async def __call__(
        self,
        handler: Callable[[TelegramObject, dict[str, Any]], Awaitable[Any]],
        event: TelegramObject,
        data: dict[str, Any],
    ) -> Any:
        user = data.get("event_from_user")
        if user is None:
            return await handler(event, data)

        user_id = int(user.id)
        now = time.monotonic()
        limit = self._limit()
        last = self._last_call.get(user_id)

        # Always allow slash-commands that reset or inspect state
        if isinstance(event, Message) and event.text:
            text = event.text.strip().lower()
            if text.startswith(("/start", "/new", "/help", "/limits", "/reset")):
                self._last_call[user_id] = now
                return await handler(event, data)

        if last is not None and (now - last) < limit:
            logger.debug("Throttled user_id=%s", user_id)
            notice = "⏳ Слишком частые запросы. Подождите пару секунд."
            if isinstance(event, CallbackQuery):
                await event.answer(notice, show_alert=False)
            elif isinstance(event, Message):
                await event.answer(notice)
            return None

        self._last_call[user_id] = now
        return await handler(event, data)
