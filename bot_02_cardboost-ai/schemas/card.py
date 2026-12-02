"""Strict Pydantic validation for Vision LLM product-card JSON."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class ProductCardSchema(BaseModel):
    """Validated product card returned by the LLM."""

    detected_product: str = Field(..., min_length=1)
    seo_title: str = Field(..., min_length=1)
    seo_description: str = Field(..., min_length=1)
    infographic_theses: list[str] = Field(..., min_length=1)
    used_keywords: list[str] = Field(default_factory=list)

    @field_validator("detected_product", "seo_title", "seo_description", mode="before")
    @classmethod
    def _strip_text(cls, value: object) -> str:
        text = str(value or "").strip()
        if not text:
            raise ValueError("Field must be a non-empty string")
        return text

    @field_validator("infographic_theses", mode="before")
    @classmethod
    def _normalize_theses(cls, value: object) -> list[str]:
        if not isinstance(value, list):
            raise ValueError("infographic_theses must be a list")
        theses = [str(item).strip() for item in value if str(item).strip()]
        if not theses:
            raise ValueError("infographic_theses must not be empty")
        return theses[:5]

    @field_validator("used_keywords", mode="before")
    @classmethod
    def _normalize_keywords(cls, value: object) -> list[str]:
        if value is None:
            return []
        if not isinstance(value, list):
            return [str(value).strip()] if str(value).strip() else []
        return [str(item).strip() for item in value if str(item).strip()]

    def to_dict(self) -> dict:
        """Plain dict for JSON storage and Telegram formatting."""
        return self.model_dump()
