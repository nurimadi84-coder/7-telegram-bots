"""Application settings loaded from environment variables."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated runtime configuration for CardBoost AI bot."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    bot_token: str = Field(..., alias="BOT_TOKEN")
    openai_api_key: str = Field(..., alias="OPENAI_API_KEY")
    openai_base_url: str = Field(
        default="https://api.openai.com/v1",
        alias="OPENAI_BASE_URL",
    )
    openai_model: str = Field(default="gpt-4o-mini", alias="OPENAI_MODEL")
    daily_free_limit: int = Field(default=10, alias="DAILY_FREE_LIMIT", ge=1)
    throttle_rate_seconds: float = Field(
        default=3.0,
        alias="THROTTLE_RATE_SECONDS",
        ge=0.0,
    )
    max_history_messages: int = Field(
        default=6,
        alias="MAX_HISTORY_MESSAGES",
        ge=1,
        le=50,
    )
    db_path: str = Field(default="data/cardboost.db", alias="DB_PATH")


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
