"""Inline keyboards for marketplace selection and card actions."""

from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup


def marketplace_keyboard() -> InlineKeyboardMarkup:
    """Buttons to choose Wildberries / Ozon / Kaspi."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="🟣 Wildberries",
                    callback_data="mp:wildberries",
                ),
            ],
            [
                InlineKeyboardButton(
                    text="🔵 Ozon",
                    callback_data="mp:ozon",
                ),
            ],
            [
                InlineKeyboardButton(
                    text="🔴 Kaspi",
                    callback_data="mp:kaspi",
                ),
            ],
        ]
    )


def skip_specs_keyboard() -> InlineKeyboardMarkup:
    """Allow generation using only the product photo."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="⚡ Сгенерировать только по фото",
                    callback_data="specs:skip",
                ),
            ],
        ]
    )


def card_actions_keyboard() -> InlineKeyboardMarkup:
    """Actions under a finished card: regenerate or start over."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [
                InlineKeyboardButton(
                    text="🔄 Перегенерировать",
                    callback_data="card:regenerate",
                ),
            ],
            [
                InlineKeyboardButton(
                    text="🆕 Новый товар",
                    callback_data="card:new",
                ),
            ],
        ]
    )
