"""Global commands: /start, /new, /limits, /help (any FSM state)."""

from __future__ import annotations

from aiogram import Router
from aiogram.filters import Command, CommandStart, StateFilter
from aiogram.fsm.context import FSMContext
from aiogram.types import Message

from config import get_settings
from database.db import (
    clear_dialog_history,
    get_today_usage,
    register_user,
)
from handlers.card_flow import release_busy
from keyboards.inline import marketplace_keyboard
from states.card_states import CardForm

router = Router(name="common")

WELCOME_TEXT = (
    "<b>CardBoost AI</b> — генератор продающих карточек для маркетплейсов.\n\n"
    "За <b>до 30 секунд</b> по одному фото товара вы получите:\n"
    "• SEO-заголовок под лимиты площадки\n"
    "• продающее SEO-описание с ключами\n"
    "• 5 коротких тезисов для инфографики\n\n"
    "После генерации можно <b>дорабатывать карточку текстом</b> "
    "(например: «сделай заголовок короче»).\n\n"
    "Выберите маркетплейс:"
)

HELP_TEXT = (
    "<b>Инструкция CardBoost AI</b>\n\n"
    "<b>Фото:</b> одно чёткое фото товара или файл JPEG/PNG/WebP до 10 МБ "
    "(не стикер).\n"
    "<b>Ключи:</b> 3–4 характеристики одним сообщением "
    "(пример: <i>хлопок 100%, оверсайз, футболка женская белая</i>).\n\n"
    "<b>Лимиты заголовков:</b>\n"
    "• Wildberries — до 60 символов\n"
    "• Ozon — до 150 символов\n"
    "• Kaspi — до 90 символов\n\n"
    "<b>Команды:</b>\n"
    "/start — регистрация и меню площадок\n"
    "/new — сброс диалога и новый товар\n"
    "/limits — остаток суточных генераций\n"
    "/help — эта инструкция"
)


async def reset_to_marketplace(
    message: Message,
    state: FSMContext,
    *,
    user_id: int | None,
    text: str,
) -> None:
    """Clear FSM + dialog history and open marketplace choice."""
    if user_id is not None:
        release_busy(user_id)
        await clear_dialog_history(user_id)
    await state.clear()
    await state.set_state(CardForm.choosing_marketplace)
    await message.answer(
        text,
        reply_markup=marketplace_keyboard(),
        parse_mode="HTML",
    )


@router.message(CommandStart(), StateFilter("*"))
async def cmd_start(message: Message, state: FSMContext) -> None:
    """Register user, reset stuck states/history, show marketplace menu."""
    user = message.from_user
    user_id = user.id if user else None
    if user is not None:
        await register_user(user.id, user.username)
    await reset_to_marketplace(
        message,
        state,
        user_id=user_id,
        text=WELCOME_TEXT,
    )


@router.message(Command("new"), StateFilter("*"))
@router.message(Command("reset"), StateFilter("*"))
async def cmd_new(message: Message, state: FSMContext) -> None:
    """Force-reset FSM and clear active dialog history for a new product."""
    user = message.from_user
    await reset_to_marketplace(
        message,
        state,
        user_id=user.id if user else None,
        text=(
            "Диалог очищен ✅\n"
            "История правок сброшена. Выберите маркетплейс для нового товара:"
        ),
    )


@router.message(Command("limits"), StateFilter("*"))
async def cmd_limits(message: Message) -> None:
    """Show remaining daily generations and tariff rules."""
    user = message.from_user
    if user is None:
        return

    settings = get_settings()
    used = await get_today_usage(user.id)
    limit = settings.daily_free_limit
    left = max(0, limit - used)

    if left == 0:
        status = "⛔ Лимит на сегодня исчерпан. Новые запросы — завтра."
    elif left <= 2:
        status = "⚠️ Осталось мало генераций — используйте осознанно."
    else:
        status = "✅ Есть запас бесплатных генераций."

    await message.answer(
        f"<b>Лимиты и тарификация</b>\n\n"
        f"Бесплатный дневной пакет: <b>{limit}</b> запросов к ИИ "
        f"(первая генерация и текстовые правки считаются вместе).\n"
        f"Использовано сегодня: <b>{used}</b>\n"
        f"Осталось: <b>{left}</b>\n"
        f"Антиспам: не чаще чем раз в "
        f"<b>{settings.throttle_rate_seconds:g}</b> сек.\n\n"
        f"{status}",
        parse_mode="HTML",
    )


@router.message(Command("help"), StateFilter("*"))
async def cmd_help(message: Message) -> None:
    """Short guide for photo format, keywords and marketplace limits."""
    await message.answer(HELP_TEXT, parse_mode="HTML")
