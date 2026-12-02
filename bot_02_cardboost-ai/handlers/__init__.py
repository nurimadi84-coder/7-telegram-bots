"""Telegram handlers package."""

from aiogram import Router

from handlers.card_flow import router as card_flow_router
from handlers.common import router as common_router
from handlers.fallback import router as fallback_router


def get_root_router() -> Router:
    """Compose and return the root router with all sub-routers.

    Order matters:
    1) commands (any state)
    2) FSM card flow (+ stale callback fallback)
    3) idle catch-all for StateFilter(None)
    """
    root = Router(name="root")
    root.include_router(common_router)
    root.include_router(card_flow_router)
    root.include_router(fallback_router)
    return root
