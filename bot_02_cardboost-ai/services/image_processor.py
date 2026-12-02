"""Download Telegram photos and encode them for Vision API."""

from __future__ import annotations

import base64
import io
import logging

from aiogram import Bot
from PIL import Image

logger = logging.getLogger(__name__)

MAX_SIDE_PX = 1024
JPEG_QUALITY = 85


async def download_and_encode_image(bot: Bot, file_id: str) -> str:
    """Download a Telegram photo into memory, resize, and return base64 JPEG.

    The image is never written to disk. Longest side is capped at 1024px.
    """
    buffer = io.BytesIO()
    try:
        await bot.download(file_id, destination=buffer)
        buffer.seek(0)

        with Image.open(buffer) as img:
            if img.mode in ("RGBA", "P", "LA"):
                img = img.convert("RGB")
            elif img.mode != "RGB":
                img = img.convert("RGB")

            width, height = img.size
            longest = max(width, height)
            if longest > MAX_SIDE_PX:
                scale = MAX_SIDE_PX / float(longest)
                new_size = (
                    max(1, int(width * scale)),
                    max(1, int(height * scale)),
                )
                img = img.resize(new_size, Image.Resampling.LANCZOS)

            out = io.BytesIO()
            img.save(out, format="JPEG", quality=JPEG_QUALITY, optimize=True)
            encoded = base64.b64encode(out.getvalue()).decode("ascii")
            logger.debug(
                "Encoded image: original=%sx%s, encoded_bytes=%s",
                width,
                height,
                len(encoded),
            )
            return encoded
    finally:
        buffer.close()
