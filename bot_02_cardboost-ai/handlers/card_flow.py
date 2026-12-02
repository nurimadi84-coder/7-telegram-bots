"""FSM flow: marketplace → photo → specs → card → editing dialog."""

from __future__ import annotations

import html
import json
import logging
from typing import Any

from aiogram import Bot, F, Router
from aiogram.enums import ChatAction
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import StateFilter
from aiogram.fsm.context import FSMContext
from aiogram.types import CallbackQuery, Message
from openai import APIError, APITimeoutError, RateLimitError

from config import get_settings
from database.db import (
    add_dialog_message,
    clear_dialog_history,
    get_recent_dialog,
    get_today_usage,
    save_generation,
)
from keyboards.inline import (
    card_actions_keyboard,
    marketplace_keyboard,
    skip_specs_keyboard,
)
from services.ai_generator import generate_product_card
from services.image_processor import download_and_encode_image
from states.card_states import CardForm

router = Router(name="card_flow")
logger = logging.getLogger(__name__)

# In-flight generation lock: throttle alone is ~3s, LLM may run much longer.
_busy_users: set[int] = set()

MARKETPLACE_LABELS = {
    "wildberries": "🟣 Wildberries",
    "ozon": "🔵 Ozon",
    "kaspi": "🔴 Kaspi",
}

TELEGRAM_SAFE_LIMIT = 4000
MAX_IMAGE_DOCUMENT_BYTES = 10 * 1024 * 1024
API_FAIL_TEXT = (
    "⚠️ Сервис ИИ временно перегружен. Ваши фото и данные сохранены — "
    "нажмите «🔄 Перегенерировать» через 10 секунд."
)
BUSY_TEXT = (
    "⏳ Уже обрабатываю ваш предыдущий запрос. "
    "Дождитесь ответа — повторно отправлять не нужно."
)
PHOTO_ACCEPTED_TEXT = (
    "Фото получено ✅\n\n"
    "Отправьте <b>3–4 характеристики и ключевые слова</b> одним сообщением.\n"
    "Пример: <i>хлопок 100%, оверсайз, футболка женская белая, базовая</i>\n\n"
    "Или нажмите кнопку ниже, чтобы сгенерировать карточку только по фото."
)


def release_busy(user_id: int) -> None:
    """Clear in-flight lock (used by /start and /new)."""
    _busy_users.discard(user_id)


def _describe_unexpected(message: Message) -> str:
    if message.sticker:
        return "стикер"
    if message.voice or message.audio:
        return "аудио/голосовое"
    if message.video or message.video_note:
        return "видео"
    if message.document:
        return "документ/файл"
    if message.animation:
        return "GIF"
    if message.photo:
        return "фото"
    if message.text:
        return "текст"
    return "это сообщение"


def _format_card_messages(card: dict[str, Any], marketplace: str) -> list[str]:
    label = MARKETPLACE_LABELS.get(marketplace, marketplace)
    product = html.escape(str(card.get("detected_product", "")))
    title = html.escape(str(card.get("seo_title", "")))
    description = html.escape(str(card.get("seo_description", "")))
    theses = card.get("infographic_theses") or []
    theses_lines = "\n".join(f"• {html.escape(str(t))}" for t in theses)
    used = card.get("used_keywords") or []
    used_line = ", ".join(html.escape(str(k)) for k in used) if used else "—"

    header = (
        f"<b>Готовая карточка</b> · {html.escape(label)}\n"
        f"Товар: <b>{product}</b>\n\n"
        f"<b>SEO-заголовок</b>\n"
        f"<code>{title}</code>\n\n"
        f"<b>Тезисы для инфографики</b>\n"
        f"{theses_lines}\n\n"
        f"<b>Использованные ключи:</b> {used_line}\n\n"
        f"<i>Можете написать правку текстом</i> "
        f"(например: «Сделай заголовок короче»)."
    )
    description_block = (
        f"<b>SEO-описание</b>\n"
        f"<code>{description}</code>"
    )
    combined = f"{header}\n\n{description_block}"
    if len(combined) <= TELEGRAM_SAFE_LIMIT:
        return [combined]
    return [header, description_block]


async def _ensure_quota(user_id: int, reply_target: Message | Bot, chat_id: int) -> bool:
    settings = get_settings()
    used = await get_today_usage(user_id)
    if used < settings.daily_free_limit:
        return True
    text = (
        f"⛔ Дневной лимит исчерпан ({settings.daily_free_limit} запросов к ИИ). "
        "Посмотрите /limits или продолжите завтра."
    )
    if isinstance(reply_target, Message):
        await reply_target.answer(text)
    else:
        await reply_target.send_message(chat_id, text)
    return False


async def _send_card_result(
    bot: Bot,
    chat_id: int,
    card: dict[str, Any],
    marketplace: str,
) -> None:
    messages = _format_card_messages(card, marketplace)
    for index, body in enumerate(messages):
        markup = card_actions_keyboard() if index == len(messages) - 1 else None
        await bot.send_message(
            chat_id,
            body,
            parse_mode="HTML",
            reply_markup=markup,
        )


async def _run_generation(
    *,
    bot: Bot,
    chat_id: int,
    user_id: int,
    state: FSMContext,
    reply_to: Message | None = None,
    edit_instruction: str | None = None,
    clear_failed_branch: bool = False,
) -> None:
    """Shared pipeline for first generation, regenerate and text edits."""
    if user_id in _busy_users:
        text = BUSY_TEXT
        if reply_to is not None:
            await reply_to.answer(text)
        else:
            await bot.send_message(chat_id, text)
        return

    if not await _ensure_quota(user_id, reply_to or bot, chat_id):
        return

    data = await state.get_data()
    marketplace = data.get("marketplace")
    photo_file_id = data.get("photo_file_id")
    specs = data.get("specs", "")

    if not marketplace or not photo_file_id:
        text = "Данные сессии устарели. Нажмите /start и начните заново."
        if reply_to is not None:
            await reply_to.answer(text)
        else:
            await bot.send_message(chat_id, text)
        await state.clear()
        return

    _busy_users.add(user_id)
    try:
        if clear_failed_branch:
            await clear_dialog_history(user_id)

        settings = get_settings()
        status_msg = await bot.send_message(
            chat_id,
            "⏳ Анализирую фото товара и собираю SEO-карточку...",
        )
        await bot.send_chat_action(chat_id, ChatAction.TYPING)

        try:
            image_b64 = await download_and_encode_image(bot, photo_file_id)
            history = await get_recent_dialog(
                user_id,
                limit=settings.max_history_messages,
            )
            # For first generation / regenerate without edit, do not replay old turns
            if not edit_instruction:
                history = []

            card = await generate_product_card(
                image_base64=image_b64,
                marketplace=marketplace,
                user_specs=specs or "",
                dialog_history=history if edit_instruction else None,
                edit_instruction=edit_instruction,
            )

            keywords_for_db = edit_instruction or specs or ""
            await save_generation(
                user_id=user_id,
                marketplace=marketplace,
                keywords=keywords_for_db,
                result_json=card,
            )

            if edit_instruction:
                await add_dialog_message(user_id, "user", edit_instruction)
            else:
                await add_dialog_message(
                    user_id,
                    "user",
                    (
                        f"Маркетплейс: {marketplace}. "
                        f"Характеристики: {specs or 'только по фото'}."
                    ),
                )
            await add_dialog_message(
                user_id,
                "assistant",
                json.dumps(card, ensure_ascii=False),
            )
            await state.update_data(last_card=card)
            await state.set_state(CardForm.editing_card)

        except (APITimeoutError, RateLimitError, APIError):
            logger.exception("OpenAI API failure for user_id=%s", user_id)
            try:
                await status_msg.delete()
            except Exception:
                logger.debug("Status message delete failed", exc_info=True)
            await bot.send_message(
                chat_id,
                API_FAIL_TEXT,
                reply_markup=card_actions_keyboard(),
            )
            # Keep FSM data for regenerate
            await state.set_state(CardForm.editing_card)
            return
        except Exception:
            logger.exception("Unexpected generation failure for user_id=%s", user_id)
            try:
                await status_msg.delete()
            except Exception:
                logger.debug("Status message delete failed", exc_info=True)
            await bot.send_message(
                chat_id,
                API_FAIL_TEXT,
                reply_markup=card_actions_keyboard(),
            )
            await state.set_state(CardForm.editing_card)
            return

        try:
            await status_msg.delete()
        except Exception:
            logger.debug("Could not delete status message", exc_info=True)

        await _send_card_result(bot, chat_id, card, marketplace)
    finally:
        _busy_users.discard(user_id)


# --- Marketplace ---


@router.callback_query(
    StateFilter(CardForm.choosing_marketplace),
    F.data.startswith("mp:"),
)
async def on_marketplace_chosen(
    callback: CallbackQuery,
    state: FSMContext,
) -> None:
    if callback.data is None:
        await callback.answer()
        return

    marketplace = callback.data.split(":", 1)[1].strip().lower()
    if marketplace not in MARKETPLACE_LABELS:
        await callback.answer("Неизвестная площадка", show_alert=True)
        return

    await state.update_data(marketplace=marketplace, specs="", last_card=None)
    await state.set_state(CardForm.waiting_for_photo)
    await callback.answer()

    label = MARKETPLACE_LABELS[marketplace]
    text = (
        f"Выбрано: <b>{html.escape(label)}</b>\n\n"
        "Отправьте <b>1 фотографию</b> товара "
        "(лучше на нейтральном фоне, крупным планом)."
    )
    if callback.message is not None:
        await callback.message.answer(text, parse_mode="HTML")


@router.message(CardForm.choosing_marketplace)
async def on_choosing_marketplace_invalid(message: Message) -> None:
    kind = _describe_unexpected(message)
    await message.answer(
        f"Сейчас нужен выбор площадки кнопкой, а не {kind}.\n"
        "Нажмите одну из кнопок ниже 👇",
        reply_markup=marketplace_keyboard(),
    )


# --- Photo ---


async def _accept_product_image(message: Message, state: FSMContext, file_id: str) -> None:
    """Store file_id and advance to specs step."""
    await state.update_data(photo_file_id=file_id)
    await state.set_state(CardForm.waiting_for_specs)
    await message.answer(
        PHOTO_ACCEPTED_TEXT,
        parse_mode="HTML",
        reply_markup=skip_specs_keyboard(),
    )


@router.message(CardForm.waiting_for_photo, F.photo)
async def on_photo_received(message: Message, state: FSMContext) -> None:
    if not message.photo:
        await message.answer("Не удалось прочитать фото. Пришлите изображение ещё раз.")
        return
    await _accept_product_image(message, state, message.photo[-1].file_id)


@router.message(CardForm.waiting_for_photo, F.document)
async def on_photo_document_received(message: Message, state: FSMContext) -> None:
    """Accept uncompressed images sent as Telegram documents."""
    document = message.document
    if document is None:
        await message.answer("Не удалось прочитать файл. Пришлите изображение ещё раз.")
        return

    mime = (document.mime_type or "").lower()
    if not mime.startswith("image/"):
        await message.answer(
            "Этот файл не является изображением.\n"
            "Пришлите фото товара как <b>фото</b> или документ "
            "<code>image/jpeg</code> / <code>image/png</code> / <code>image/webp</code>.",
            parse_mode="HTML",
        )
        return

    size = document.file_size or 0
    if size > MAX_IMAGE_DOCUMENT_BYTES:
        await message.answer(
            "Файл слишком большой (лимит <b>10 МБ</b>).\n"
            "Сожмите фото или отправьте изображение меньшего размера.",
            parse_mode="HTML",
        )
        return

    await _accept_product_image(message, state, document.file_id)


@router.message(CardForm.waiting_for_photo)
async def on_photo_expected_invalid(message: Message) -> None:
    kind = _describe_unexpected(message)
    await message.answer(
        f"Ожидаю <b>фотографию товара</b>, а получено: {kind}.\n"
        "Пришлите изображение как фото или как файл "
        "(JPEG/PNG/WebP до 10 МБ), не стикер.",
        parse_mode="HTML",
    )


# --- Specs ---


@router.message(CardForm.waiting_for_specs, F.text)
async def on_specs_received(
    message: Message,
    state: FSMContext,
    bot: Bot,
) -> None:
    specs = (message.text or "").strip()
    if not specs:
        await message.answer(
            "Напишите характеристики текстом или нажмите "
            "«⚡ Сгенерировать только по фото».",
            reply_markup=skip_specs_keyboard(),
        )
        return

    await state.update_data(specs=specs)
    user = message.from_user
    if user is None:
        return
    await _run_generation(
        bot=bot,
        chat_id=message.chat.id,
        user_id=user.id,
        state=state,
        reply_to=message,
        clear_failed_branch=True,
    )


@router.message(CardForm.waiting_for_specs)
async def on_specs_invalid(message: Message) -> None:
    kind = _describe_unexpected(message)
    await message.answer(
        f"На этом шаге нужен <b>текст</b> с характеристиками "
        f"(или кнопка «только по фото»), а не {kind}.",
        parse_mode="HTML",
        reply_markup=skip_specs_keyboard(),
    )


@router.callback_query(
    StateFilter(CardForm.waiting_for_specs),
    F.data == "specs:skip",
)
async def on_specs_skip(
    callback: CallbackQuery,
    state: FSMContext,
    bot: Bot,
) -> None:
    await state.update_data(specs="")
    await callback.answer("Генерирую по фото…")
    if callback.message is None:
        return
    await _run_generation(
        bot=bot,
        chat_id=callback.message.chat.id,
        user_id=callback.from_user.id,
        state=state,
        reply_to=callback.message,
        clear_failed_branch=True,
    )


# --- Editing dialog ---


@router.message(CardForm.editing_card, F.text)
async def on_edit_instruction(
    message: Message,
    state: FSMContext,
    bot: Bot,
) -> None:
    instruction = (message.text or "").strip()
    if not instruction:
        await message.answer(
            "Напишите правку текстом или нажмите кнопку под карточкой.",
            reply_markup=card_actions_keyboard(),
        )
        return

    user = message.from_user
    if user is None:
        return
    await _run_generation(
        bot=bot,
        chat_id=message.chat.id,
        user_id=user.id,
        state=state,
        reply_to=message,
        edit_instruction=instruction,
    )


@router.message(CardForm.editing_card)
async def on_editing_invalid(message: Message) -> None:
    kind = _describe_unexpected(message)
    await message.answer(
        f"В режиме доработки карточки нужен <b>текст правки</b>, "
        f"а не {kind}.\n"
        "Пример: «Добавь ключ лен» или «Сделай описание короче».\n"
        "Либо нажмите кнопку под карточкой.",
        parse_mode="HTML",
        reply_markup=card_actions_keyboard(),
    )


@router.callback_query(
    StateFilter(CardForm.editing_card),
    F.data == "card:regenerate",
)
async def on_regenerate(
    callback: CallbackQuery,
    state: FSMContext,
    bot: Bot,
) -> None:
    data = await state.get_data()
    if not data.get("marketplace") or not data.get("photo_file_id"):
        await callback.answer(
            "Нет сохранённых данных. Нажмите /start.",
            show_alert=True,
        )
        return

    await callback.answer("Перегенерирую…")
    if callback.message is None:
        return
    await _run_generation(
        bot=bot,
        chat_id=callback.message.chat.id,
        user_id=callback.from_user.id,
        state=state,
        reply_to=callback.message,
        clear_failed_branch=True,
    )


@router.callback_query(
    StateFilter(CardForm.editing_card),
    F.data == "card:new",
)
async def on_new_product(
    callback: CallbackQuery,
    state: FSMContext,
) -> None:
    release_busy(callback.from_user.id)
    await clear_dialog_history(callback.from_user.id)
    await state.clear()
    await state.set_state(CardForm.choosing_marketplace)
    await callback.answer()
    if callback.message is not None:
        await callback.message.answer(
            "Начинаем новый товар.\nИстория диалога очищена.\nВыберите маркетплейс:",
            reply_markup=marketplace_keyboard(),
        )


@router.callback_query()
async def on_stale_callback(callback: CallbackQuery) -> None:
    """Fallback for outdated inline buttons that no longer match FSM state."""
    await callback.answer(
        "Эта кнопка устарела. Нажмите /new для запуска нового товара.",
        show_alert=True,
    )
    if callback.message is not None:
        try:
            await callback.message.edit_reply_markup(reply_markup=None)
        except TelegramBadRequest:
            logger.debug("Could not clear stale keyboard", exc_info=True)
