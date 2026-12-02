"""Database package."""

from database.db import (
    add_dialog_message,
    clear_dialog_history,
    get_recent_dialog,
    get_today_generations_count,
    get_today_usage,
    init_db,
    register_user,
    save_generation,
)

__all__ = [
    "init_db",
    "register_user",
    "get_today_generations_count",
    "get_today_usage",
    "save_generation",
    "add_dialog_message",
    "get_recent_dialog",
    "clear_dialog_history",
]
