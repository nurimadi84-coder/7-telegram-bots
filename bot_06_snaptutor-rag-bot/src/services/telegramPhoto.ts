import type { Context } from "grammy";
import { config } from "../config.js";

export interface PhotoBase64 {
  mimeType: string;
  base64: string;
  dataUrl: string;
}

/**
 * Скачивает самое большое фото из сообщения в память (base64).
 */
export async function downloadPhotoAsBase64(
  ctx: Context,
): Promise<PhotoBase64> {
  const photos = ctx.message?.photo;
  if (!photos || photos.length === 0) {
    throw new Error("No photo in message");
  }

  const largest = photos[photos.length - 1]!;
  const file = await ctx.api.getFile(largest.file_id);

  if (!file.file_path) {
    throw new Error("Telegram did not return file_path for photo");
  }

  const url = `https://api.telegram.org/file/bot${config.BOT_TOKEN}/${file.file_path}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to download photo: HTTP ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  const lowerPath = file.file_path.toLowerCase();
  let mimeType = "image/jpeg";
  if (lowerPath.endsWith(".png")) mimeType = "image/png";
  else if (lowerPath.endsWith(".webp")) mimeType = "image/webp";
  else if (lowerPath.endsWith(".gif")) mimeType = "image/gif";

  const base64 = buffer.toString("base64");
  return {
    mimeType,
    base64,
    dataUrl: `data:${mimeType};base64,${base64}`,
  };
}
