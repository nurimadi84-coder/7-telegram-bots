"""FSM states for CardBoost AI.

State map:
  /start|/new → choosing_marketplace → waiting_for_photo → waiting_for_specs
              → (throttle + daily limit) → card output → editing_card
"""

from aiogram.fsm.state import State, StatesGroup


class CardForm(StatesGroup):
    """Linear intake plus iterative editing dialog."""

    choosing_marketplace = State()
    waiting_for_photo = State()
    waiting_for_specs = State()
    editing_card = State()
