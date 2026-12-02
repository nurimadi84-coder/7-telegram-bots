"""SQLite persistence: users, generations, dialog history."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import aiosqlite

from config import get_settings


def _db_path() -> Path:
    return Path(get_settings().db_path)


async def init_db() -> None:
    """Create data directory and required tables if they do not exist."""
    path = _db_path()
    path.parent.mkdir(parents=True, exist_ok=True)

    async with aiosqlite.connect(path) as db:
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                user_id INTEGER PRIMARY KEY,
                username TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                total_generations INTEGER DEFAULT 0
            )
            """
        )
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS generations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                marketplace TEXT NOT NULL,
                keywords TEXT,
                result_json TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(user_id)
            )
            """
        )
        await db.execute(
            """
            CREATE TABLE IF NOT EXISTS dialog_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        await db.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_dialog_messages_user_id
            ON dialog_messages(user_id)
            """
        )
        await db.commit()


async def register_user(user_id: int, username: str | None) -> None:
    """Insert a user on first /start; refresh username if already registered."""
    async with aiosqlite.connect(_db_path()) as db:
        await db.execute(
            """
            INSERT OR IGNORE INTO users (user_id, username)
            VALUES (?, ?)
            """,
            (user_id, username),
        )
        await db.execute(
            """
            UPDATE users SET username = ?
            WHERE user_id = ? AND (username IS NULL OR username != ?)
            """,
            (username, user_id, username),
        )
        await db.commit()


async def get_today_generations_count(user_id: int) -> int:
    """Alias kept for compatibility — counts LLM usages for today."""
    return await get_today_usage(user_id)


async def get_today_usage(user_id: int) -> int:
    """Count all LLM requests today (primary generations + text edits)."""
    async with aiosqlite.connect(_db_path()) as db:
        cursor = await db.execute(
            """
            SELECT COUNT(*)
            FROM generations
            WHERE user_id = ?
              AND date(created_at, 'localtime') = date('now', 'localtime')
            """,
            (user_id,),
        )
        row = await cursor.fetchone()
        return int(row[0]) if row else 0


async def save_generation(
    user_id: int,
    marketplace: str,
    keywords: str,
    result_json: dict[str, Any] | str,
) -> int:
    """Persist a generation/edit result and increment the user's total counter."""
    payload = (
        result_json
        if isinstance(result_json, str)
        else json.dumps(result_json, ensure_ascii=False)
    )

    async with aiosqlite.connect(_db_path()) as db:
        cursor = await db.execute(
            """
            INSERT INTO generations (user_id, marketplace, keywords, result_json)
            VALUES (?, ?, ?, ?)
            """,
            (user_id, marketplace, keywords, payload),
        )
        await db.execute(
            """
            UPDATE users
            SET total_generations = total_generations + 1
            WHERE user_id = ?
            """,
            (user_id,),
        )
        await db.commit()
        return int(cursor.lastrowid or 0)


async def add_dialog_message(user_id: int, role: str, content: str) -> int:
    """Append a user/assistant replica to dialog history."""
    if role not in {"user", "assistant"}:
        raise ValueError(f"Invalid dialog role: {role}")

    async with aiosqlite.connect(_db_path()) as db:
        cursor = await db.execute(
            """
            INSERT INTO dialog_messages (user_id, role, content)
            VALUES (?, ?, ?)
            """,
            (user_id, role, content),
        )
        await db.commit()
        return int(cursor.lastrowid or 0)


async def get_recent_dialog(user_id: int, limit: int = 6) -> list[dict[str, str]]:
    """Return the last N dialog messages in chronological order."""
    if limit < 1:
        return []

    async with aiosqlite.connect(_db_path()) as db:
        db.row_factory = aiosqlite.Row
        cursor = await db.execute(
            """
            SELECT role, content
            FROM (
                SELECT id, role, content
                FROM dialog_messages
                WHERE user_id = ?
                ORDER BY id DESC
                LIMIT ?
            ) AS recent
            ORDER BY id ASC
            """,
            (user_id, limit),
        )
        rows = await cursor.fetchall()
        return [{"role": str(row["role"]), "content": str(row["content"])} for row in rows]


async def clear_dialog_history(user_id: int) -> None:
    """Delete all dialog messages for the user (/new, Новый товар)."""
    async with aiosqlite.connect(_db_path()) as db:
        await db.execute(
            "DELETE FROM dialog_messages WHERE user_id = ?",
            (user_id,),
        )
        await db.commit()
