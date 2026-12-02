"""Catch-all handlers for idle (no FSM state) chats."""

from __future__ import annotations

from aiogram import Router
from aiogram.filters import StateFilter
from aiogram.types import Message

router = Router(name="fallback")

IDLE_TEXT = (
    "Сейчас генерация карточки не запущена.\n"
    "Нажмите /start, чтобы выбрать маркетплейс и начать."
)


@router.message(StateFilter(None))
async def on_idle_message(message: Message) -> None:
    """Polite hint when the user writes outside any active FSM flow."""
    await message.answer(IDLE_TEXT)
